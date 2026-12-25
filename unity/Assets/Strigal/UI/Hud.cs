using System;
using System.Collections.Generic;
using Strigal.Core;
using Strigal.Gameplay;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.UI;
using UnityEngine.UI;

namespace Strigal.UI
{
    /// <summary>Прицел, подсказка, сообщения, меню старта и паузы, отладочная панель (F3).</summary>
    public sealed class Hud : MonoBehaviour
    {
        static readonly Color Panel = new Color(0.16f, 0.13f, 0.10f, 0.94f), Shade = new Color(0.10f, 0.08f, 0.06f, 0.45f);
        static readonly Color Cream = new Color(0.98f, 0.94f, 0.85f), Accent = new Color(0.80f, 0.45f, 0.22f), Muted = new Color(0.36f, 0.30f, 0.24f);

        public GameRoot root;
        public PlaySession session;
        public PlayerController player;
        public Interactor interactor;
        [Tooltip("Шрифт проекта: во встроенном шрифте Unity в Web нет кириллицы")] public Font font;

        readonly List<IDisposable> subscriptions = new List<IDisposable>();
        GameObject menu, playHud, promptBox, toastBox, debugBox;
        Text prompt, toast, debug, title, status, sensitivityText, playText, languageText, saveText, controls, lockHint, asideText, quitText;
        Button play, save, setAside;
        string toastKey;
        float toastUntil, frameTime = 1f / 60f;

        public Button PlayButton => play;
        public bool MenuVisible => menu.activeSelf;
        public string PromptText => promptBox.activeSelf ? prompt.text : "";
        public string ToastText => toastBox.activeSelf ? toast.text : "";

        void Start()
        {
            BuildCanvas();
            BuildEventSystem();
            subscriptions.Add(root.Bus.Subscribe<LanguageChanged>(_ => Refresh()));
            subscriptions.Add(root.Bus.Subscribe<SaveStateChanged>(_ => Refresh()));
            subscriptions.Add(root.Bus.Subscribe<StationUsed>(e => { toastKey = e.MessageKey; toastUntil = Time.unscaledTime + 2.5f; }));
            session.Changed += Refresh;
            Refresh();
        }

        void OnDestroy()
        {
            foreach (var s in subscriptions) s.Dispose();
            session.Changed -= Refresh;
        }

        void Update()
        {
            var target = interactor.Target;
            promptBox.SetActive(target != null);
            if (target != null) prompt.text = root.Text.Format("prompt.format", root.Text[target.PromptKey]);
            toastBox.SetActive(toastKey != null && Time.unscaledTime < toastUntil);
            if (toastBox.activeSelf) toast.text = root.Text[toastKey];

            frameTime = Mathf.Lerp(frameTime, Time.unscaledDeltaTime, 0.05f);
            if (Keyboard.current != null && Keyboard.current.f3Key.wasPressedThisFrame) debugBox.SetActive(!debugBox.activeSelf);
            if (debugBox.activeSelf)
                debug.text = root.Text.Format("debug.format", Mathf.RoundToInt(1f / frameTime), player.transform.position.ToString("F1"),
                    root.Text[session.State == PlayState.Playing ? "debug.playing" : "debug.paused"], root.Text[root.SaveStatusKey], Application.version);
        }

        void Refresh()
        {
            var t = root.Text;
            var playing = session.State == PlayState.Playing;
            menu.SetActive(!playing);
            playHud.SetActive(playing);
            title.text = t[session.Started ? "menu.title.pause" : "menu.title.start"];
            playText.text = t[session.Started ? "menu.continue" : "menu.start"];
            lockHint.text = session.LockFailed ? t["menu.click_again"] : "";
            controls.text = t["menu.controls"];
            sensitivityText.text = t.Format("menu.sensitivity", root.Sensitivity.ToString("0.0"));
            languageText.text = t["menu.language"];
            saveText.text = t["menu.save"];
            asideText.text = t["menu.save_set_aside"];
            if (quitText != null) quitText.text = t["menu.quit"];
            status.text = t[root.SaveStatusKey];
            save.gameObject.SetActive(!root.SaveProtected);
            setAside.gameObject.SetActive(root.SaveProtected);
        }

        void BuildEventSystem()
        {
            var go = new GameObject("EventSystem", typeof(EventSystem));
            go.transform.SetParent(transform, false);
            go.AddComponent<InputSystemUIInputModule>().AssignDefaultActions();
        }

        void BuildCanvas()
        {
            var canvasGo = new GameObject("Canvas", typeof(Canvas), typeof(CanvasScaler), typeof(GraphicRaycaster));
            canvasGo.transform.SetParent(transform, false);
            canvasGo.GetComponent<Canvas>().renderMode = RenderMode.ScreenSpaceOverlay;
            var scaler = canvasGo.GetComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(1280, 800);
            scaler.screenMatchMode = CanvasScaler.ScreenMatchMode.Expand;
            var canvas = canvasGo.transform;

            playHud = Rect("PlayHud", canvas, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero).gameObject;
            Box("CrosshairEdge", playHud.transform, Center, Vector2.zero, new Vector2(9, 9), new Color(0, 0, 0, 0.45f));
            Box("Crosshair", playHud.transform, Center, Vector2.zero, new Vector2(5, 5), Cream);
            (promptBox, prompt) = Bubble("Prompt", new Vector2(0.5f, 0.5f), new Vector2(0, -90), 24);
            (toastBox, toast) = Bubble("Toast", new Vector2(0.5f, 0f), new Vector2(0, 110), 22);

            debugBox = Box("Debug", canvas, new Vector2(0, 1), new Vector2(200, -84), new Vector2(380, 148), Panel).gameObject;
            debug = Label(debugBox.transform, 17, TextAnchor.UpperLeft, Cream);
            debug.rectTransform.offsetMin = new Vector2(12, 8);
            debug.rectTransform.offsetMax = new Vector2(-12, -8);
            debugBox.SetActive(false);

            var shade = Rect("Menu", canvas, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero);
            shade.gameObject.AddComponent<Image>().color = Shade;
            menu = shade.gameObject;
            var panel = Box("Panel", menu.transform, Center, Vector2.zero, new Vector2(660, 580), Panel).transform;
            title = Line(panel, 228, 60, 44, Cream);
            play = MakeButton(panel, 148, 380, 64, Accent, 28, out playText, session.RequestPlay);
            lockHint = Line(panel, 98, 28, 18, new Color(1f, 0.78f, 0.45f));
            sensitivityText = Line(panel, 62, 30, 20, Cream);
            BuildSlider(panel, 30);
            MakeButton(panel, -24, 380, 46, Muted, 20, out languageText, root.ToggleLanguage);
            save = MakeButton(panel, -82, 380, 46, Muted, 20, out saveText, root.Save);
            setAside = MakeButton(panel, -82, 480, 46, Accent, 20, out asideText, root.SetAsideAndSave);
            status = Line(panel, -130, 44, 17, Cream);
#if !UNITY_WEBGL
            MakeButton(panel, -182, 380, 46, Muted, 20, out quitText, () => { root.Save(); Application.Quit(); });
#endif
            controls = Line(panel, -244, 50, 16, new Color(0.86f, 0.80f, 0.70f));
        }

        static readonly Vector2 Center = new Vector2(0.5f, 0.5f);

        static RectTransform Rect(string name, Transform parent, Vector2 min, Vector2 max, Vector2 pos, Vector2 size)
        {
            var r = new GameObject(name, typeof(RectTransform)).GetComponent<RectTransform>();
            r.SetParent(parent, false);
            r.anchorMin = min; r.anchorMax = max; r.anchoredPosition = pos; r.sizeDelta = size;
            return r;
        }

        static Image Box(string name, Transform parent, Vector2 anchor, Vector2 pos, Vector2 size, Color color)
        {
            var image = Rect(name, parent, anchor, anchor, pos, size).gameObject.AddComponent<Image>();
            image.color = color;
            return image;
        }

        Text Label(Transform parent, int size, TextAnchor align, Color color)
        {
            var text = Rect("Text", parent, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero).gameObject.AddComponent<Text>();
            text.font = font; text.fontSize = size; text.alignment = align; text.color = color; text.raycastTarget = false;
            return text;
        }

        Text Line(Transform panel, float y, float height, int size, Color color) =>
            Label(Rect("Line", panel, Center, Center, new Vector2(0, y), new Vector2(620, height)), size, TextAnchor.MiddleCenter, color);

        (GameObject, Text) Bubble(string name, Vector2 anchor, Vector2 pos, int size)
        {
            var box = Box(name, playHud.transform, anchor, pos, Vector2.zero, new Color(0.16f, 0.13f, 0.10f, 0.82f));
            box.raycastTarget = false;
            var layout = box.gameObject.AddComponent<HorizontalLayoutGroup>();
            layout.padding = new RectOffset(18, 18, 9, 9);
            var fit = box.gameObject.AddComponent<ContentSizeFitter>();
            fit.horizontalFit = fit.verticalFit = ContentSizeFitter.FitMode.PreferredSize;
            return (box.gameObject, Label(box.transform, size, TextAnchor.MiddleCenter, Cream));
        }

        Button MakeButton(Transform panel, float y, float width, float height, Color color, int size, out Text label, Action click)
        {
            var image = Box("Button", panel, Center, new Vector2(0, y), new Vector2(width, height), color);
            var button = image.gameObject.AddComponent<Button>();
            // без навигации: Enter и пробел не должны нажимать «Продолжить»
            button.navigation = new Navigation { mode = Navigation.Mode.None };
            button.onClick.AddListener(() => click());
            label = Label(image.transform, size, TextAnchor.MiddleCenter, Cream);
            return button;
        }

        void BuildSlider(Transform panel, float y)
        {
            var bar = Box("Sensitivity", panel, Center, new Vector2(0, y), new Vector2(380, 14), Muted);
            var area = Rect("Area", bar.transform, Vector2.zero, Vector2.one, Vector2.zero, new Vector2(-18, 0));
            var handle = Box("Handle", area, Center, Vector2.zero, new Vector2(18, 14), Cream);
            var slider = bar.gameObject.AddComponent<Slider>();
            slider.navigation = new Navigation { mode = Navigation.Mode.None };
            slider.targetGraphic = handle;
            slider.handleRect = handle.rectTransform;
            slider.minValue = GameRoot.MinSensitivity;
            slider.maxValue = GameRoot.MaxSensitivity;
            slider.value = root.Sensitivity;
            slider.onValueChanged.AddListener(v => { root.SetSensitivity(v); Refresh(); });
        }
    }
}
