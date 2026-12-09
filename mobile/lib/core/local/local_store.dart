import 'dart:convert';

import 'package:path/path.dart' as path;
import 'package:sqflite/sqflite.dart';
import 'local_operation.dart';

class CachedValue {
  const CachedValue(this.data, this.savedAt);
  final Map<String, dynamic> data;
  final DateTime savedAt;
}

/// Account and API environment are both part of every storage key.
/// Tokens and passwords must never be passed to this store.
class LocalStore {
  LocalStore({required this.scope, DatabaseFactory? factory, this.databasePath})
      : _factory = factory ?? databaseFactory;

  static const fileName = 'smart_cmms_offline_v1.db';
  final String scope;
  final DatabaseFactory _factory;
  final String? databasePath;
  Future<Database>? _opening;

  String _account(String user) => jsonEncode([scope, user]);
  Future<Database> get database => _opening ??= _open();
  Future<Database> _open() async {
    try {
      final file = databasePath ??
          path.join(await _factory.getDatabasesPath(), fileName);
      return await _factory.openDatabase(file,
          options: OpenDatabaseOptions(
              version: 2,
              onUpgrade: (db, oldVersion, newVersion) async {
                if (oldVersion < 2) await _syncColumns(db);
              },
              onCreate: (db, version) async {
                await db.execute('''CREATE TABLE cache (
                  account TEXT NOT NULL, kind TEXT NOT NULL, key TEXT NOT NULL,
                  data TEXT NOT NULL, saved_at TEXT NOT NULL,
                  PRIMARY KEY(account, kind, key))''');
                await db.execute('''CREATE TABLE operations (
                  sequence INTEGER PRIMARY KEY AUTOINCREMENT,
                  account TEXT NOT NULL, uuid TEXT NOT NULL UNIQUE,
                  type TEXT NOT NULL, target_id TEXT NOT NULL,
                  payload TEXT NOT NULL, created_at TEXT NOT NULL,
                  status TEXT NOT NULL DEFAULT 'PENDING'
                    CHECK(status IN ('PENDING','SYNCED','CONFLICT','FAILED')),
                  error TEXT)''');
                await db.execute(
                    'CREATE INDEX queue_account ON operations(account, sequence)');
                await _syncColumns(db);
              }));
    } catch (_) {
      _opening = null;
      rethrow;
    }
  }

  static Future<void> _syncColumns(DatabaseExecutor db) async {
    await db.execute('ALTER TABLE operations ADD COLUMN envelope TEXT');
    await db.execute('ALTER TABLE operations ADD COLUMN result TEXT');
    await db.execute(
        'ALTER TABLE operations ADD COLUMN retryable INTEGER NOT NULL DEFAULT 1');
    await db.execute(
        'ALTER TABLE operations ADD COLUMN resolved INTEGER NOT NULL DEFAULT 0');
  }

  /// Persist the exact wire request before HTTP; retries must never rebase it.
  Future<void> freeze(
      String user, String uuid, Map<String, dynamic> envelope) async {
    await (await database).update(
        'operations', {'envelope': jsonEncode(envelope)},
        where: 'account=? AND uuid=? AND envelope IS NULL',
        whereArgs: [_account(user), uuid]);
  }

  Future<void> recordResult(
      String user, String uuid, Map<String, dynamic> result) async {
    await (await database).update(
        'operations',
        {
          'status': result['status'],
          'result': jsonEncode(result),
          'retryable': result['retryable'] == true ? 1 : 0,
          'error': result['error'] ?? result['code'],
        },
        where: 'account=? AND uuid=?',
        whereArgs: [_account(user), uuid]);
  }

  /// Replace optimistic data only after fresh server reads succeed.
  Future<void> reconcile(String user, String id, Map<String, Object?>? order,
      Map<String, Object?>? materials, Map<String, Object?>? pending,
      {bool resolve = false,
      LocalOperation? replacement,
      Map<String, Object?>? projection,
      Map<String, Object?>? material}) async {
    await (await database).transaction((txn) async {
      final account = _account(user);
      if (replacement != null) {
        final active = await txn.query('operations',
            where: 'account=? AND target_id=? AND resolved=0 AND status<>?',
            whereArgs: [account, id, 'SYNCED']);
        if (!resolve ||
            projection == null ||
            order == null ||
            active.length != 1 ||
            active.single['status'] != 'CONFLICT' ||
            active.single['uuid'] != replacement.payload['retryOf'] ||
            replacement.targetId != id) {
          throw StateError('Queue changed while preparing conflict retry.');
        }
      }
      final rows =
          await txn.query('cache', where: 'account=?', whereArgs: [account]);
      for (final row in rows) {
        final data = jsonDecode(row['data'] as String) as Map<String, dynamic>;
        final kind = row['kind'];
        if (kind == 'assigned') {
          if (!(data['items'] as List).any((item) => item['id'] == id)) {
            continue;
          }
          final items = (data['items'] as List)
              .map((item) => item['id'] == id ? order : item)
              .where((item) => item != null)
              .toList();
          final removed = (data['items'] as List).length - items.length;
          // Other items on this page are still as old as the original fetch.
          await txn.update(
              'cache',
              {
                'data': jsonEncode({
                  ...data,
                  'items': items,
                  'total': (data['total'] as int) - removed
                })
              },
              where: 'account=? AND kind=? AND key=?',
              whereArgs: [account, 'assigned', row['key']]);
        } else if ((kind == 'local_material' || kind == 'material_detail') &&
                data['workOrderId'] == id ||
            kind == 'materials' &&
                (row['key'] as String).startsWith('materials:$id:') ||
            (kind == 'projection' || kind == 'order') && row['key'] == id) {
          await txn.delete('cache',
              where: 'account=? AND kind=? AND key=?',
              whereArgs: [account, kind, row['key']]);
        }
      }
      if (order != null) await _put(txn, user, 'order', id, order);
      if (materials != null) {
        await _put(txn, user, 'materials', 'materials:$id:all:1', materials);
      }
      if (pending != null) {
        await _put(txn, user, 'materials', 'materials:$id:pending:1', pending);
      }
      if (resolve) {
        await txn.update('operations', {'resolved': 1},
            where: 'account=? AND target_id=? AND status<>?',
            whereArgs: [account, id, 'SYNCED']);
      }
      if (replacement != null) {
        await _insertOperation(txn, user, replacement);
        await _put(txn, user, 'projection', id, projection!);
        if (material != null) {
          await _put(
              txn, user, 'local_material', material['id'] as String, material);
        }
      }
    });
  }

  Future<CachedValue?> read(String user, String kind, String key) async {
    final rows = await (await database).query('cache',
        where: 'account=? AND kind=? AND key=?',
        whereArgs: [_account(user), kind, key]);
    if (rows.isEmpty) return null;
    return CachedValue(
        jsonDecode(rows.single['data'] as String) as Map<String, dynamic>,
        DateTime.parse(rows.single['saved_at'] as String));
  }

  Future<void> put(
      String user, String kind, String key, Map<String, Object?> data) async {
    await _put(await database, user, kind, key, data);
  }

  Future<void> _put(DatabaseExecutor db, String user, String kind, String key,
      Map<String, Object?> data) async {
    await db.insert(
        'cache',
        {
          'account': _account(user),
          'kind': kind,
          'key': key,
          'data': jsonEncode(data),
          'saved_at': DateTime.now().toUtc().toIso8601String(),
        },
        conflictAlgorithm: ConflictAlgorithm.replace);
  }

  Future<void> remove(String user, String kind, String key) async {
    await (await database).delete('cache',
        where: 'account=? AND kind=? AND key=?',
        whereArgs: [_account(user), kind, key]);
  }

  Future<List<CachedValue>> all(String user, String kind) async {
    final rows = await (await database).query('cache',
        where: 'account=? AND kind=?',
        whereArgs: [_account(user), kind],
        orderBy: 'saved_at');
    return rows
        .map((r) => CachedValue(
            jsonDecode(r['data'] as String) as Map<String, dynamic>,
            DateTime.parse(r['saved_at'] as String)))
        .toList();
  }

  Future<void> invalidateWork(String user, String id) async {
    // Drop list snapshots too: a revoked assignment must not reappear offline.
    await (await database).delete('cache',
        where: 'account=? AND (kind=? OR key=? OR key LIKE ?)',
        whereArgs: [_account(user), 'assigned', id, 'materials:$id:%']);
  }

  /// Projection and queued intent commit together, or both roll back.
  Future<void> enqueue(
      String user, LocalOperation operation, Map<String, Object?> projection,
      {Map<String, Object?>? material,
      Map<String, Object?>? updatedDraft,
      bool deleteDraft = false}) async {
    await (await database).transaction((txn) async {
      await _insertOperation(txn, user, operation);
      await _put(txn, user, 'projection', operation.targetId, projection);
      if (material != null) {
        await _put(
            txn, user, 'local_material', material['id'] as String, material);
      }
      if (deleteDraft) {
        await txn.delete('cache',
            where: 'account=? AND kind=? AND key=?',
            whereArgs: [_account(user), 'draft', operation.targetId]);
      } else if (updatedDraft != null) {
        await _put(txn, user, 'draft', operation.targetId, updatedDraft);
      }
    });
  }

  Future<void> _insertOperation(
          DatabaseExecutor txn, String user, LocalOperation operation) =>
      txn.insert('operations', {
        'account': _account(user),
        'uuid': operation.uuid,
        'type': operation.type,
        'target_id': operation.targetId,
        'payload': jsonEncode(operation.payload),
        'created_at': operation.createdAt.toUtc().toIso8601String(),
        'status': 'PENDING',
      }).then((_) {});

  Future<List<Map<String, dynamic>>> localMaterials(
      String user, String workId) async {
    final rows = await (await database).query('cache',
        where: 'account=? AND kind=?',
        whereArgs: [_account(user), 'local_material']);
    return rows
        .map((row) => jsonDecode(row['data'] as String) as Map<String, dynamic>)
        .where((row) => row['workOrderId'] == workId)
        .toList();
  }

  Future<List<LocalOperation>> operations(String user) async {
    final rows = await (await database).query('operations',
        where: 'account=?', whereArgs: [_account(user)], orderBy: 'sequence');
    return rows
        .map((r) => LocalOperation(
            uuid: r['uuid'] as String,
            type: r['type'] as String,
            targetId: r['target_id'] as String,
            payload: jsonDecode(r['payload'] as String) as Map<String, dynamic>,
            createdAt: DateTime.parse(r['created_at'] as String),
            status: r['status'] as String,
            error: r['error'] as String?,
            envelope: r['envelope'] == null
                ? null
                : jsonDecode(r['envelope'] as String) as Map<String, dynamic>,
            result: r['result'] == null
                ? null
                : jsonDecode(r['result'] as String) as Map<String, dynamic>,
            retryable: r['retryable'] == 1,
            resolved: r['resolved'] == 1))
        .toList();
  }

  Future<void> close() async {
    final pending = _opening;
    if (pending != null) await (await pending).close();
    _opening = null;
  }
}
