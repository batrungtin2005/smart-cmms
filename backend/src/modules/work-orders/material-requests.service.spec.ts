import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { DataSource, EntityManager } from "typeorm";
import { Part } from "../parts/entities/part.entity";
import { MaterialRequestItem } from "./entities/material-request-item.entity";
import {
  MaterialRequest,
  MaterialRequestStatus,
} from "./entities/material-request.entity";
import { WorkOrderStatus } from "./entities/work-order.enums";
import { MaterialRequestsService } from "./material-requests.service";

describe("MaterialRequestsService.create", () => {
  const technician = { id: "tech", role: { name: "TECHNICIAN" } };
  const order = {
    id: "wo",
    assignedTechnicianId: technician.id,
    status: WorkOrderStatus.IN_PROGRESS,
  };
  const item = { partId: "abcdef01-0000-4000-8000-000000000001", quantity: 3 };
  const input = { items: [item], notes: "Replace damaged bearings" };

  function setup() {
    const manager = {
      findOne: jest.fn().mockResolvedValue(order),
      existsBy: jest.fn().mockResolvedValue(true),
      create: jest.fn((_entity, data) => data),
      save: jest.fn(async (entity, data) =>
        entity === MaterialRequest ? { ...data, id: "mr" } : data,
      ),
      update: jest.fn(),
      query: jest.fn(),
    };
    const transaction = jest.fn((work) => work(manager));
    const service = new MaterialRequestsService({
      transaction,
    } as unknown as DataSource);
    // Isolate request creation from the separate detail query.
    jest.spyOn(service, "detail").mockResolvedValue({
      id: "mr",
      items: [],
    } as MaterialRequest & { items: MaterialRequestItem[] });
    return { service, manager, transaction };
  }

  it.each([WorkOrderStatus.IN_PROGRESS, WorkOrderStatus.ON_HOLD])(
    "records a pending request on %s without issuing or reserving stock",
    async (status) => {
      const { service, manager } = setup();
      manager.findOne.mockResolvedValue({ ...order, status });
      await service.create(order.id, input, technician);

      expect(manager.existsBy).toHaveBeenCalledWith(Part, {
        id: item.partId,
        isActive: true,
      });
      expect(manager.save).toHaveBeenCalledWith(MaterialRequest, {
        workOrderId: order.id,
        requestedById: technician.id,
        status: MaterialRequestStatus.PENDING,
        notes: input.notes,
      });
      expect(manager.save).toHaveBeenCalledWith(MaterialRequestItem, [
        { ...item, requestId: "mr" },
      ]);
      expect(manager.save).toHaveBeenCalledTimes(2);
      expect(manager.update).not.toHaveBeenCalled();
      expect(manager.query).not.toHaveBeenCalled();
    },
  );

  it("uses the caller's transaction during offline sync", async () => {
    const { service, manager, transaction } = setup();
    await service.create(
      order.id,
      input,
      technician,
      manager as unknown as EntityManager,
    );
    expect(transaction).not.toHaveBeenCalled();
    expect(service.detail).toHaveBeenCalledWith("mr", technician, manager);
  });

  it("refuses warehouse staff and hides orders assigned to another technician", async () => {
    const { service, manager } = setup();
    await expect(
      service.create(order.id, input, {
        id: "keeper",
        role: { name: "WAREHOUSE_KEEPER" },
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.create(order.id, input, {
        ...technician,
        id: "other",
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(manager.save).not.toHaveBeenCalled();
  });

  it.each([
    WorkOrderStatus.OPEN,
    WorkOrderStatus.ASSIGNED,
    WorkOrderStatus.COMPLETED,
    WorkOrderStatus.CLOSED,
    WorkOrderStatus.CANCELLED,
    WorkOrderStatus.REWORK_REQUIRED,
  ])("blocks requests while the order is %s", async (status) => {
    const { service, manager } = setup();
    manager.findOne.mockResolvedValue({ ...order, status });
    await expect(
      service.create(order.id, input, technician),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(manager.save).not.toHaveBeenCalled();
  });

  it("rejects a repeated part even when its UUID casing differs", async () => {
    const { service, manager } = setup();
    const duplicate = { ...item, partId: item.partId.toUpperCase() };
    await expect(
      service.create(order.id, { items: [item, duplicate] }, technician),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(manager.save).not.toHaveBeenCalled();
  });

  it("does not save a partial request if a later part is inactive or missing", async () => {
    const { service, manager } = setup();
    manager.existsBy.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const missing = { ...item, partId: "ffffffff-0000-4000-8000-000000000002" };
    await expect(
      service.create(order.id, { items: [item, missing] }, technician),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(manager.save).not.toHaveBeenCalled();
  });
});
