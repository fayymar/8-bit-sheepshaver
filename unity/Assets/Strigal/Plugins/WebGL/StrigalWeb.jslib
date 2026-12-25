mergeInto(LibraryManager.library, {
  // 1, если курсор действительно захвачен браузером
  StrigalPointerLocked: function () { return document.pointerLockElement ? 1 : 0; },
  // Unity откладывает захват до следующего события ввода, поэтому первый клик не срабатывал.
  // Просим сразу: после клика браузер ещё считает действие пользовательским. Отказ видно по StrigalPointerLocked.
  StrigalRequestPointerLock: function () {
    var canvas = Module["canvas"];
    if (!canvas.requestPointerLock) return;
    var request = canvas.requestPointerLock();
    if (request && request.catch) request.catch(function () {});
  },
  // Переносит файлы из памяти страницы в IndexedDB; callback(1) только после успешной записи
  StrigalSyncFiles: function (callback) {
    FS.syncfs(false, function (err) {
      if (err) console.warn('STRIGAL syncfs failed: ' + err);
      {{{ makeDynCall('vi', 'callback') }}}(err ? 0 : 1);
    });
  }
});
