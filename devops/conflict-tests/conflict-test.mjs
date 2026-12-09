#!/usr/bin/env node
// =============================================================================
// SMART CMMS - KỊCH BẢN KIỂM THỬ XUNG ĐỘT ĐỒNG BỘ (SV06, tuần 5-6)
//
// Chứng minh server xử lý an toàn khi nhiều người thao tác mâu thuẫn:
//   CF-01  2 KTV offline cùng xin phụ tùng cuối cùng, 2 thủ kho duyệt cùng lúc
//          -> chỉ 1 lần xuất kho thành công, tồn kho không âm
//   CF-02  Cùng 1 yêu cầu bị duyệt 2 lần cùng lúc -> 1 thành công, 1 bị 409
//   CF-03  Gửi lại cùng lô đồng bộ (mất mạng giữa chừng) -> không xử lý lặp
//   CF-04  Dùng lại operationUuid với nội dung khác -> CONFLICT
//   CF-05  Phiếu bị giao lại cho KTV khác khi KTV cũ đang offline
//          -> KTV cũ đồng bộ bị từ chối, KTV mới làm được
//   CF-06  2 thao tác offline cùng dựa trên 1 phiên bản phiếu (sequence cũ)
//          -> chỉ 1 thao tác được ghi, thao tác còn lại CONFLICT
//
// Chạy (Node >= 18, không cần cài thêm gói):
//   node devops/conflict-tests/conflict-test.mjs
//   BASE_URL=http://localhost:3100/api/v1 node devops/conflict-tests/conflict-test.mjs
// Cần chạy trước: devops/postman/seed-test-users.sql (qa_admin, qa_manager,
// qa_tech, qa_tech2, qa_kho; mật khẩu Test@123).
// =============================================================================
import { randomUUID } from "node:crypto";

const BASE = process.env.BASE_URL ?? "http://localhost:3000/api/v1";
const PASSWORD = process.env.TEST_PASSWORD ?? "Test@123";
const RUN = String(Date.now()).slice(-7);

const results = [];
function check(id, name, ok, detail) {
  results.push({ id, name, ok: !!ok, detail });
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
}

async function call(token, method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, data: json.data, message: json.message };
}

async function must(token, method, path, body) {
  const r = await call(token, method, path, body);
  if (r.status >= 300)
    throw new Error(`${method} ${path} -> ${r.status} ${JSON.stringify(r.message)}`);
  return r.data;
}

async function login(username) {
  const d = await must(null, "POST", "/auth/login", { username, password: PASSWORD });
  return { token: d.accessToken, id: d.user.id, username };
}

const seq = async (token, woId) =>
  (await must(token, "GET", `/work-orders/${woId}`)).syncSequence;
const stock = async (token, partId) =>
  Number((await must(token, "GET", `/parts/${partId}`)).currentStock);
const now = (offsetMs = 0) => new Date(Date.now() + offsetMs).toISOString();

function op(type, targetId, extra = {}) {
  return { operationUuid: randomUUID(), type, targetId, occurredAt: now(), payload: {}, ...extra };
}
const sync = (user, operations) => must(user.token, "POST", "/sync/batch", { operations });

async function newWorkOrder(admin, assetId, tech, title) {
  const wo = await must(admin.token, "POST", "/work-orders", {
    assetId,
    title: `${title} ${RUN}`,
    type: "CORRECTIVE",
    priority: "HIGH",
    breakdownTime: now(-60_000),
  });
  await must(admin.token, "PATCH", `/work-orders/${wo.id}/assign`, {
    assignedTechnicianId: tech.id,
  });
  return wo.id;
}

async function main() {
  console.log(`Smart CMMS conflict test - ${BASE} - run ${RUN}\n`);
  const [admin, manager, tech1, tech2, keeper] = await Promise.all(
    ["qa_admin", "qa_manager", "qa_tech", "qa_tech2", "qa_kho"].map(login),
  );

  // ---- Chuẩn bị: 1 thiết bị, 1 phụ tùng chỉ còn đúng 1 cái trong kho
  const asset = await must(admin.token, "POST", "/assets", {
    assetCode: `AST-CF-${RUN}`,
    name: `Bơm ly tâm test xung đột ${RUN}`,
    category: "Bơm",
    criticality: "HIGH",
  });
  const part = await must(admin.token, "POST", "/parts", {
    partCode: `PRT-CF-${RUN}`,
    name: `Phớt cơ khí test xung đột ${RUN}`,
    category: "Phớt",
    unit: "Cái",
    unitPrice: 250000,
    currentStock: 1,
    minimumStock: 1,
  });

  // =========================================================================
  console.log("CF-01  2 KTV offline cùng xin phụ tùng cuối cùng");
  const woA = await newWorkOrder(manager, asset.id, tech1, "Rò rỉ phớt bơm A");
  const woB = await newWorkOrder(manager, asset.id, tech2, "Rò rỉ phớt bơm B");
  const [seqA, seqB] = await Promise.all([seq(tech1.token, woA), seq(tech2.token, woB)]);

  // Mỗi KTV khi mất mạng ghi 2 thao tác: bắt đầu việc -> xin 1 phớt.
  const startA = op("START_WORK_ORDER", woA, { expectedSequence: seqA });
  const reqA = op("REQUEST_MATERIALS", woA, {
    dependsOn: startA.operationUuid,
    payload: { items: [{ partId: part.id, quantity: 1 }], notes: "Thay phớt (offline)" },
  });
  const startB = op("START_WORK_ORDER", woB, { expectedSequence: seqB });
  const reqB = op("REQUEST_MATERIALS", woB, {
    dependsOn: startB.operationUuid,
    payload: { items: [{ partId: part.id, quantity: 1 }], notes: "Thay phớt (offline)" },
  });
  // Có mạng lại: 2 máy gửi lô cùng lúc
  const [batchA, batchB] = await Promise.all([
    sync(tech1, [startA, reqA]),
    sync(tech2, [startB, reqB]),
  ]);
  const all = [...batchA.results, ...batchB.results];
  check("CF-01", "Cả 4 thao tác offline được đồng bộ (SYNCED)",
    all.every((r) => r.status === "SYNCED"), all.map((r) => r.status).join(","));
  const requestA = batchA.results[1].data?.requestId;
  const requestB = batchB.results[1].data?.requestId;
  check("CF-01", "Gửi yêu cầu chưa trừ kho (tồn vẫn = 1)", (await stock(admin.token, part.id)) === 1);

  // Thủ kho và Admin bấm duyệt 2 yêu cầu cùng lúc
  const approvals = await Promise.all([
    call(keeper.token, "PATCH", `/material-requests/${requestA}/approve`),
    call(admin.token, "PATCH", `/material-requests/${requestB}/approve`),
  ]);
  const okCount = approvals.filter((r) => r.status === 200).length;
  const loser = approvals.find((r) => r.status !== 200);
  check("CF-01", "Chỉ đúng 1 lần duyệt xuất kho thành công", okCount === 1,
    approvals.map((r) => r.status).join(","));
  check("CF-01", "Lần còn lại bị từ chối với thông báo rõ ràng",
    loser && [400, 409].includes(loser.status) && loser.message,
    loser && `${loser.status} ${JSON.stringify(loser.message)}`);
  const after = await stock(admin.token, part.id);
  check("CF-01", "Tồn kho cuối = 0, không âm", after === 0, `tồn = ${after}`);
  const pendingId = approvals[0].status === 200 ? requestB : requestA;
  const pending = await must(keeper.token, "GET", `/material-requests/${pendingId}`);
  check("CF-01", "Yêu cầu thua vẫn PENDING để thủ kho xử lý sau", pending.status === "PENDING", pending.status);

  // =========================================================================
  console.log("\nCF-02  Cùng 1 yêu cầu bị duyệt 2 lần cùng lúc");
  await must(admin.token, "POST", "/part-transactions/import", {
    partId: part.id,
    quantity: 5,
    unitPrice: 250000,
    referenceCode: `PNK-CF-${RUN}`,
  });
  const double = await Promise.all([
    call(keeper.token, "PATCH", `/material-requests/${pendingId}/approve`),
    call(admin.token, "PATCH", `/material-requests/${pendingId}/approve`),
  ]);
  check("CF-02", "1 lần duyệt thành công, 1 lần nhận 409",
    double.map((r) => r.status).sort().join(",") === "200,409",
    double.map((r) => r.status).join(","));
  const s2 = await stock(admin.token, part.id);
  check("CF-02", "Chỉ trừ kho 1 lần (5 + 0 - 1 = 4)", s2 === 4, `tồn = ${s2}`);

  // =========================================================================
  console.log("\nCF-03  Gửi lại cùng lô đồng bộ (mất phản hồi, app gửi lại)");
  const replay = await sync(tech1, [startA, reqA]);
  check("CF-03", "Server trả lại kết quả cũ (replayed), không thực hiện lại",
    replay.results.every((r) => r.replayed === true && r.status === "SYNCED"),
    replay.results.map((r) => `${r.status}/${r.replayed}`).join(","));
  check("CF-03", "Không sinh yêu cầu vật tư mới (cùng requestId)",
    replay.results[1].data?.requestId === requestA);
  const list = await must(keeper.token, "GET", `/material-requests?workOrderId=${woA}`);
  check("CF-03", "Phiếu A chỉ có đúng 1 yêu cầu vật tư", list.meta.total === 1, `total = ${list.meta.total}`);
  const s3 = await stock(admin.token, part.id);
  check("CF-03", "Tồn kho không đổi sau khi gửi lại", s3 === 4, `tồn = ${s3}`);

  // =========================================================================
  console.log("\nCF-04  Dùng lại operationUuid nhưng đổi nội dung");
  const tampered = { ...reqA, payload: { items: [{ partId: part.id, quantity: 3 }] } };
  const [r4] = (await sync(tech1, [tampered])).results;
  check("CF-04", "Bị từ chối CONFLICT / IDEMPOTENCY_KEY_REUSED",
    r4.status === "CONFLICT" && r4.code === "IDEMPOTENCY_KEY_REUSED", `${r4.status}/${r4.code}`);
  const [r4b] = (await sync(tech2, [startA])).results;
  check("CF-04", "KTV khác gửi trùng UUID của người khác cũng bị CONFLICT",
    r4b.status === "CONFLICT", `${r4b.status}/${r4b.code}`);

  // =========================================================================
  console.log("\nCF-05  Phiếu bị giao lại khi KTV cũ đang offline");
  const woC = await newWorkOrder(manager, asset.id, tech1, "Motor kêu to C");
  const seqC_tech1 = await seq(tech1.token, woC); // KTV1 tải phiếu rồi mất mạng
  await must(manager.token, "PATCH", `/work-orders/${woC}/assign`, { assignedTechnicianId: tech2.id });
  const seqC_tech2 = await seq(tech2.token, woC);
  // Cả 2 KTV cùng gửi "Bắt đầu công việc" cùng lúc
  const [c1, c2] = await Promise.all([
    sync(tech1, [op("START_WORK_ORDER", woC, { expectedSequence: seqC_tech1 })]),
    sync(tech2, [op("START_WORK_ORDER", woC, { expectedSequence: seqC_tech2 })]),
  ]);
  check("CF-05", "KTV mới (được giao) bắt đầu thành công", c2.results[0].status === "SYNCED", c2.results[0].status);
  check("CF-05", "KTV cũ bị CONFLICT: phiếu đã giao cho người khác",
    c1.results[0].status === "CONFLICT", `${c1.results[0].code} ${c1.results[0].error}`);
  const woCNow = await must(manager.token, "GET", `/work-orders/${woC}`);
  check("CF-05", "Phiếu IN_PROGRESS, người nhận là KTV mới",
    woCNow.status === "IN_PROGRESS" && woCNow.assignedTechnicianId === tech2.id,
    `${woCNow.status}`);

  // =========================================================================
  console.log("\nCF-06  2 thao tác offline cùng dựa trên phiên bản phiếu cũ");
  const woD = await newWorkOrder(manager, asset.id, tech1, "Quá nhiệt D");
  const seqD = await seq(tech1.token, woD);
  // Ví dụ 2 thiết bị của cùng KTV (điện thoại + máy tính bảng) cùng ghi offline
  const [d1, d2] = await Promise.all([
    sync(tech1, [op("START_WORK_ORDER", woD, { expectedSequence: seqD })]),
    sync(tech1, [op("START_WORK_ORDER", woD, { expectedSequence: seqD })]),
  ]);
  const ds = [d1.results[0], d2.results[0]];
  check("CF-06", "Chỉ 1 thao tác được ghi, thao tác còn lại CONFLICT",
    ds.map((r) => r.status).sort().join(",") === "CONFLICT,SYNCED",
    ds.map((r) => `${r.status}/${r.code ?? ""}`).join(","));
  const hist = (await must(manager.token, "GET", `/work-orders/${woD}`)).statusHistory;
  const starts = hist.filter((h) => h.toStatus === "IN_PROGRESS").length;
  check("CF-06", "Lịch sử phiếu chỉ có 1 lần chuyển sang IN_PROGRESS", starts === 1, `${starts} lần`);

  // =========================================================================
  const failed = results.filter((r) => !r.ok);
  console.log(`\nKết quả: ${results.length - failed.length}/${results.length} kiểm tra đạt`);
  if (process.env.REPORT_JSON) {
    const { writeFileSync } = await import("node:fs");
    writeFileSync(process.env.REPORT_JSON, JSON.stringify({ base: BASE, run: RUN, at: new Date().toISOString(), results }, null, 2));
  }
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => {
  console.error("\nLỖI khi chạy kịch bản:", e.message);
  process.exit(2);
});
