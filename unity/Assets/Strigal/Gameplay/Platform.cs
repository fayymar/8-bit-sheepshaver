using System;
using UnityEngine;
#if UNITY_WEBGL && !UNITY_EDITOR
using System.Runtime.InteropServices;
#endif

namespace Strigal.Gameplay
{
    public interface ICursorLock
    {
        bool IsLocked { get; }
        void Request();
        void Release();
    }

    public sealed class SystemCursorLock : ICursorLock
    {
#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")] static extern int StrigalPointerLocked();
        [DllImport("__Internal")] static extern void StrigalRequestPointerLock();
        // Браузер захватывает курсор асинхронно и может отказать, поэтому спрашиваем его, а не Unity
        public bool IsLocked => StrigalPointerLocked() == 1;
#else
        public bool IsLocked => Cursor.lockState == CursorLockMode.Locked;
#endif
        public void Request()
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            StrigalRequestPointerLock();
#endif
            Cursor.lockState = CursorLockMode.Locked;
            Cursor.visible = false;
        }
        public void Release() { Cursor.lockState = CursorLockMode.None; Cursor.visible = true; }
    }

    /// <summary>Гарантирует, что записанные файлы переживут закрытие. На Windows делать нечего, в Web это IndexedDB.</summary>
    public static class FileSync
    {
#if UNITY_WEBGL && !UNITY_EDITOR
        delegate void Done(int ok);
        [DllImport("__Internal")] static extern void StrigalSyncFiles(Done callback);
        static bool running;
        static Action<bool> queued, current;

        public static void Flush(Action<bool> done)
        {
            if (running) { queued += done; return; }
            running = true;
            current = done;
            StrigalSyncFiles(OnDone);
        }

        [AOT.MonoPInvokeCallback(typeof(Done))]
        static void OnDone(int ok)
        {
            running = false;
            var done = current;
            current = null;
            done?.Invoke(ok == 1);
            if (queued == null) return;
            var next = queued;
            queued = null;
            Flush(next);
        }
#else
        public static void Flush(Action<bool> done) => done(true);
#endif
    }
}
