abstract interface class SyncWorkOrders {
  bool get syncing;
  bool get syncAvailable;
  Stream<void> get syncChanges;
  Future<void> synchronize(String user, {bool manual = true});
  Future<void> useServerVersion(String user, String workId);
}
