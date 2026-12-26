using System;
using UnityEngine;
using UnityEngine.InputSystem;

namespace Strigal.Gameplay
{
    public enum PlayState { Paused, Requesting, Playing, Browsing }

    /// <summary>
    /// Пауза и захват курсора. Играть можно только с захваченным курсором; захват просит только клик по кнопке.
    /// Esc, потеря фокуса и отказ браузера ведут в паузу, ввод игры при этом выключен и сброшен.
    /// Browsing — открыт экран магазина: курсор свободен, ферма живёт, персонаж стоит.
    /// </summary>
    [DefaultExecutionOrder(-50)]
    public sealed class PlaySession : MonoBehaviour
    {
        const float RequestTimeout = 1.5f;

        public ICursorLock CursorLock = new SystemCursorLock();
        public PlayState State { get; private set; } = PlayState.Paused;
        public bool Started { get; private set; }
        public bool LockFailed { get; private set; }
        /// <summary>Какой экран открыт поверх игры: shop, mail, room, stats.</summary>
        public string Screen { get; private set; } = "";
        /// <summary>Играть нельзя: идёт эпилог или прохождение закончено.</summary>
        public bool Blocked;
        /// <summary>Игрок в помещении №7: ферма ждёт.</summary>
        public bool Indoors;
        public event Action Changed;

        public InputAction Move { get; private set; }
        public InputAction Look { get; private set; }
        public InputAction Interact { get; private set; }
        public InputAction Shear { get; private set; }
        public InputAction Rotate { get; private set; }
        public InputAction RotateStep { get; private set; }
        public InputAction Release { get; private set; }
        public InputAction Mail { get; private set; }
        public InputAction Stats { get; private set; }
        /// <summary>Клавиши 1–6.</summary>
        public InputAction[] Slots { get; private set; }
        InputActionMap player;
        InputAction pause, close;
        float requestedAt;

        void Awake()
        {
            player = new InputActionMap("Player");
            Move = player.AddAction("Move", InputActionType.Value);
            Move.AddCompositeBinding("2DVector").With("Up", "<Keyboard>/w").With("Down", "<Keyboard>/s")
                .With("Left", "<Keyboard>/a").With("Right", "<Keyboard>/d");
            Look = player.AddAction("Look", InputActionType.PassThrough, "<Mouse>/delta");
            Interact = player.AddAction("Interact", InputActionType.Button, "<Keyboard>/e");
            Shear = player.AddAction("Shear", InputActionType.Button, "<Mouse>/leftButton");
            RotateStep = player.AddAction("RotateStep", InputActionType.PassThrough, "<Mouse>/scroll/y");
            Rotate = player.AddAction("Rotate", InputActionType.Value);
            Rotate.AddCompositeBinding("1DAxis").With("Negative", "<Keyboard>/z").With("Positive", "<Keyboard>/x");
            Release = player.AddAction("Release", InputActionType.Button, "<Keyboard>/q");
            Mail = player.AddAction("Mail", InputActionType.Button, "<Keyboard>/l");
            Stats = player.AddAction("Stats", InputActionType.Button, "<Keyboard>/tab");
            Slots = new InputAction[6];
            for (var i = 0; i < Slots.Length; i++) Slots[i] = player.AddAction("Slot" + (i + 1), InputActionType.Button, "<Keyboard>/" + (i + 1));
            pause = player.AddAction("Pause", InputActionType.Button, "<Keyboard>/escape");
            close = new InputAction("CloseScreen", InputActionType.Button);
            close.AddBinding("<Keyboard>/e");
            close.AddBinding("<Keyboard>/escape");
        }

        /// <summary>Время идёт: идёт игра или открыт экран поверх неё.</summary>
        public bool Running => State == PlayState.Playing || State == PlayState.Browsing;
        /// <summary>Ферма живёт. В помещении №7 она стоит.</summary>
        public bool FarmRuns => Running && !Indoors;

        void OnDestroy() { player.Dispose(); close.Dispose(); }

        public void OpenScreen(string screen = "shop")
        {
            if (State != PlayState.Playing) return;
            // клавиши не сбрасываются: окно в фокусе, а сброшенная и всё ещё нажатая E сразу закрыла бы экран
            StopInput();
            close.Enable();
            Screen = screen;
            Set(PlayState.Browsing);
        }

        /// <summary>Закрыть экран и вернуться в игру. Если браузер не отдаст курсор, откроется меню паузы.</summary>
        public void CloseScreen() { if (State == PlayState.Browsing) StartRequest(); }

        /// <summary>Вызывать только из обработчика клика.</summary>
        public void RequestPlay()
        {
            if (State == PlayState.Paused && !Blocked) StartRequest();
        }

        void StartRequest()
        {
            close.Disable();
            LockFailed = false;
            requestedAt = Time.unscaledTime;
            CursorLock.Request();
            Set(PlayState.Requesting);
        }

        public void Pause()
        {
            if (State == PlayState.Paused) return;
            close.Disable();
            StopInput();
            // отпускание клавиши вне окна до игры не дойдёт, поэтому сбрасываем устройства
            if (Keyboard.current != null) InputSystem.ResetDevice(Keyboard.current);
            Set(PlayState.Paused);
        }

        void StopInput()
        {
            player.Disable();
            CursorLock.Release();
        }

        void Set(PlayState s) { State = s; Changed?.Invoke(); }

        void Update()
        {
            if (State == PlayState.Requesting)
            {
                if (CursorLock.IsLocked)
                {
                    Started = true;
                    player.Enable();
                    Set(PlayState.Playing);
                }
                else if (Time.unscaledTime - requestedAt > RequestTimeout) { LockFailed = true; Pause(); }
            }
            else if (State == PlayState.Browsing) { if (close.WasPressedThisFrame()) CloseScreen(); }
            else if (State == PlayState.Playing && (pause.WasPressedThisFrame() || !CursorLock.IsLocked)) Pause();
        }

        void OnApplicationFocus(bool focused) { if (!focused) Pause(); }
    }
}
