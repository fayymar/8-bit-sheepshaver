using System;
using System.Collections.Generic;
using System.Linq;
using Strigal.Core;
using Strigal.Economy;
using Strigal.Gameplay;
using Strigal.World;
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
        public StoryScreen story;
        public SettingsScreen settings;
        [Tooltip("Шрифт проекта: во встроенном шрифте Unity в Web нет кириллицы")] public Font font;

        readonly List<IDisposable> subscriptions = new List<IDisposable>();
        GameObject menu, playHud, hintBox, promptBox, toastBox, debugBox, shornBox;
        RectTransform shornFill;
        Text prompt, toast, debug, title, status, playText, controls, lockHint, hint, mail, coins, plan, bag, herd, crew, shorn;
        Button play;
        CanvasScaler hudScaler;
        sealed class Entry { public string Key; public RectTransform Rect; public Text Text; public Func<bool> Visible; }
        readonly List<Entry> entries = new List<Entry>();
        float newGameAsked = float.NegativeInfinity;
        int arrived = -1;
        float letterNotice = float.PositiveInfinity;
        string letterTitle;
        string toastKey;
        object[] toastArgs;
        float toastUntil, frameTime = 1f / 60f;

        public Button PlayButton => play;
        public bool MenuVisible => menu.activeSelf;
        public string HintText => hintBox.activeSelf ? hint.text : "";
        /// <summary>Пункт меню по ключу строки: для проверок, которые нажимают его мышью.</summary>
        public RectTransform MenuItem(string key) => entries.First(e => e.Key == key).Rect;
        public string PromptText => promptBox.activeSelf ? prompt.text : "";
        public string ToastText => toastBox.activeSelf ? toast.text : "";

        void Start()
        {
            BuildCanvas();
            BuildEventSystem();
            subscriptions.Add(root.Bus.Subscribe<LanguageChanged>(_ => Refresh()));
            subscriptions.Add(root.Bus.Subscribe<SaveStateChanged>(_ => Refresh()));
            subscriptions.Add(root.Bus.Subscribe<StationUsed>(e => Say(e.MessageKey, e.Args)));
            subscriptions.Add(root.Bus.Subscribe<Notice>(e => Say(e.MessageKey, e.Args)));
            session.Changed += Refresh;
            story.MenuChanged += Refresh;
            settings.Changed += Refresh;
            Refresh();
        }

        void OnDestroy()
        {
            foreach (var s in subscriptions) s.Dispose();
            session.Changed -= Refresh;
            story.MenuChanged -= Refresh;
            settings.Changed -= Refresh;
        }

        void Say(string key, object[] args) { if (key == null) return; toastKey = key; toastArgs = args; toastUntil = Time.unscaledTime + (key == "milestone.door" || key.EndsWith("plan_done") || key.EndsWith("all_plans") ? 9f : 3f); }

        string Kg(long grams) => Units.Kg(grams, root.Text.Language);
        Text[] slotTexts;
        Image[] slotBoxes;
        Image testBox;
        Text testLabel;

        string Words(string key, object[] args) =>
            args == null ? root.Text[key] : root.Text.Format(key, args.Select(a => a is Grams g ? Kg(g.Value) : a is TextKey k ? root.Text[k.Value] : a).ToArray());

        void UpdateFarm()
        {
            var farm = root.Farm;
            coins.text = root.Text.Format("hud.coins", farm.State.Coins);
            var p = farm.Plan;
            var progress = Units.Progress(farm.State.CreditedGrams, p.ThresholdGrams, root.Text.Language);
            plan.text = farm.AllPlansDone ? root.Text.Format("hud.plans_done", progress)
                : root.Text.Format("hud.plan", farm.State.PlansCompleted + 1, root.Text["plan." + p.Id], p.CreditFactor, progress, Units.Percent(farm.State.CreditedGrams, p.ThresholdGrams));
            bag.text = root.Text.Format("hud.bag", Kg(farm.State.BagGrams), Kg(farm.BagCapacityGrams));
            bag.color = farm.BagRoom == 0 ? new Color(1f, 0.70f, 0.35f) : Cream;
            var ready = farm.Count(SheepState.ReadyNormal);
            herd.text = root.Text.Format("hud.herd", ready, farm.State.Sheep.Count);
            if (ready == 0 && farm.Count(SheepState.Growing) > 0)
                herd.text += "\n" + root.Text.Format("hud.next", (farm.State.Sheep.Where(s => s.State == SheepState.Growing).Min(s => s.RegrowMsLeft) + 999) / 1000);
            if (farm.GoldenWaiting > 0) herd.text += "\n" + root.Text.Format("hud.gold", farm.GoldenWaiting);
            if (farm.Flow.CoinsPerMinute > 0) herd.text += "\n" + root.Text.Format("hud.income", farm.Flow.CoinsPerMinute);
            var key = GameSettings.Hints ? Hints.Current(farm) : null;
            hintBox.SetActive(key != null && !session.Indoors);
            if (key != null) hint.text = root.Text[key];
            crew.transform.parent.gameObject.SetActive(farm.Apprentices > 0 || farm.AutoStations > 0);
            crew.text = root.Text.Format("hud.crew", farm.Crew.SheepPerMinute, Kg(farm.Crew.GramsPerMinute)) + "\n" + root.Text["crew.limit." + farm.Crew.Main];
            for (var i = 0; i < slotBoxes.Length; i++)
            {
                var tool = farm.Balance.Tools[i];
                slotBoxes[i].gameObject.SetActive(farm.Owns(tool));
                slotBoxes[i].color = tool.Id == farm.State.SelectedTool ? Accent : new Color(0.16f, 0.13f, 0.10f, 0.82f);
                slotTexts[i].text = (i + 1) + "\n" + root.Text["tool." + tool.Id + ".short"];
            }
            testBox.gameObject.SetActive(root.ToolTest);
            testLabel.text = root.Text["hud.test"];
            var sheep = interactor.Target is ShearingTable table ? farm.On(table.stationId) : farm.OnTable;
            shornBox.SetActive(sheep != null);
            if (sheep == null) return;
            var part = Farm.ShornPermille(sheep);
            shorn.text = root.Text.Format("hud.shorn", part / 10);
            shornFill.anchorMax = new Vector2(part / 1000f, 1);
        }

        /// <summary>О письме за план говорит само событие плана, об остальных — короткое сообщение после того, что его вызвало.</summary>
        void UpdateMail()
        {
            var farm = root.Farm;
            var unread = farm.Unread;
            mail.transform.parent.gameObject.SetActive(unread > 0);
            mail.text = root.Text.Format("hud.mail", unread);
            var n = 0;
            Letter last = null;
            foreach (var l in Letters.All) if (l.Trigger != Letter.When.Plan && farm.Arrived(l)) { n++; last = l; }
            if (arrived >= 0 && n > arrived) { letterNotice = Time.time + 3.5f; letterTitle = "letter." + last.Id + ".title"; }
            arrived = n;
            if (Time.time >= letterNotice && session.State == PlayState.Playing) { letterNotice = float.PositiveInfinity; root.Bus.Publish(new Notice("mail.new", new object[] { new TextKey(letterTitle) })); }
        }

        void NewGame()
        {
            // у начатой игры спрашиваем второй раз той же кнопкой
            if (!root.Farm.Ended && root.Farm.State.FactGrams > 0 && Time.unscaledTime - newGameAsked > 5) { newGameAsked = Time.unscaledTime; Refresh(); return; }
            root.NewGame();
        }

        void Update()
        {
            UpdateFarm();
            UpdateMail();
            if (session.State == PlayState.Playing && session.Mail.WasPressedThisFrame()) session.OpenScreen(StoryScreen.MailScreen);
            else if (session.State == PlayState.Playing && session.Stats.WasPressedThisFrame()) session.OpenScreen(StatsScreen.ScreenId);
            else if (session.State == PlayState.Browsing && session.Screen == StatsScreen.ScreenId && Keyboard.current != null && Keyboard.current.tabKey.wasPressedThisFrame) session.CloseScreen();
            else if (session.State == PlayState.Browsing && session.Screen == StoryScreen.MailScreen && Keyboard.current != null && Keyboard.current.lKey.wasPressedThisFrame) session.CloseScreen();
            var target = interactor.Target;
            // во время стрижки подсказка закрывала бы овцу
            promptBox.SetActive(target != null && target.PromptKey != null && !session.Shear.IsPressed());
            if (promptBox.activeSelf)
            {
                var line = Words(target.PromptKey, target.PromptArgs);
                prompt.text = target.PromptIsAction ? root.Text.Format("prompt.format", line) : line;
            }
            toastBox.SetActive(toastKey != null && Time.unscaledTime < toastUntil);
            if (toastBox.activeSelf) toast.text = Words(toastKey, toastArgs);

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
            menu.SetActive(!playing && session.State != PlayState.Browsing && !story.CoversMenu && !settings.Visible);
            playHud.SetActive(playing);
            title.text = t[session.Started ? "menu.title.pause" : "menu.title.start"];
            playText.text = t[root.Farm.Ended ? "menu.ended" : session.Started || root.Farm.State.FactGrams > 0 ? "menu.continue" : "menu.start"];
            play.interactable = !root.Farm.Ended;
            controls.text = t["menu.controls"];
            status.text = t[root.SaveStatusKey];
            // видимые пункты идут подряд сверху вниз
            var y = 52f;
            foreach (var e in entries)
            {
                var on = e.Visible();
                e.Rect.gameObject.SetActive(on);
                if (!on) continue;
                e.Rect.anchoredPosition = new Vector2(0, y);
                y -= 52;
                e.Text.text = t[e.Key == "menu.new_game" && Time.unscaledTime - newGameAsked <= 5 ? "menu.new_game_sure" : e.Key];
            }
            var size = GameSettings.Hud / 100f;
            hudScaler.referenceResolution = new Vector2(1280, 800) / size;
            // крупные плашки в один ряд с инструментами не помещаются и встают над ними
            var lift = size > 1 ? 66 : 0;
            Place(bag, 36 + lift); Place(herd, 60 + lift); Place(crew, 104 + lift);
            ((RectTransform)toastBox.transform).anchoredPosition = new Vector2(0, size > 1 ? -236 : -194);
            ((RectTransform)shornBox.transform).anchoredPosition = new Vector2(0, size > 1 ? -176 : -36);
        }

        static void Place(Text stat, float y) { var r = (RectTransform)stat.transform.parent; r.anchoredPosition = new Vector2(r.anchoredPosition.x, y); }

        void BuildEventSystem()
        {
            var go = new GameObject("EventSystem", typeof(EventSystem));
            go.transform.SetParent(transform, false);
            go.AddComponent<InputSystemUIInputModule>().AssignDefaultActions();
        }

        Transform MakeCanvas(string name, int order, out CanvasScaler scaler)
        {
            var go = new GameObject(name, typeof(Canvas), typeof(CanvasScaler), typeof(GraphicRaycaster));
            go.transform.SetParent(transform, false);
            go.GetComponent<Canvas>().renderMode = RenderMode.ScreenSpaceOverlay;
            go.GetComponent<Canvas>().sortingOrder = order;
            scaler = go.GetComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(1280, 800);
            scaler.screenMatchMode = CanvasScaler.ScreenMatchMode.Expand;
            return go.transform;
        }

        void BuildCanvas()
        {
            var canvas = MakeCanvas("Canvas", 0, out hudScaler);
            var over = MakeCanvas("MenuCanvas", 1, out _);

            playHud = Rect("PlayHud", canvas, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero).gameObject;
            Box("CrosshairEdge", playHud.transform, Center, Vector2.zero, new Vector2(9, 9), new Color(0, 0, 0, 0.45f));
            Box("Crosshair", playHud.transform, Center, Vector2.zero, new Vector2(5, 5), Cream);
            coins = Stat("Coins", new Vector2(0, 1), new Vector2(136, -36), 240);
            plan = Stat("Plan", new Vector2(1, 1), new Vector2(-241, -50), 460, 68);
            mail = Stat("Mail", new Vector2(0, 1), new Vector2(136, -80), 240, 36);
            bag = Stat("Bag", new Vector2(0, 0), new Vector2(156, 36), 280);
            herd = Stat("Herd", new Vector2(1, 0), new Vector2(-166, 60), 300, 96);
            crew = Stat("Crew", new Vector2(0, 0), new Vector2(246, 104), 460, 62);
            var progress = Box("Shorn", playHud.transform, new Vector2(0.5f, 1), new Vector2(0, -36), new Vector2(320, 40), new Color(0.16f, 0.13f, 0.10f, 0.82f));
            shornBox = progress.gameObject;
            shornFill = Rect("Fill", progress.transform, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero);
            shornFill.gameObject.AddComponent<Image>().color = Accent;
            shorn = Label(progress.transform, 20, TextAnchor.MiddleCenter, Cream);
            slotBoxes = new Image[6];
            slotTexts = new Text[6];
            for (var i = 0; i < 6; i++)
            {
                slotBoxes[i] = Box("Slot" + (i + 1), playHud.transform, new Vector2(0.5f, 0), new Vector2(-262.5f + i * 105, 42), new Vector2(100, 56), Panel);
                slotTexts[i] = Label(slotBoxes[i].transform, 14, TextAnchor.MiddleCenter, Cream);
            }
            testBox = Box("Test", playHud.transform, new Vector2(0.5f, 1), new Vector2(0, -70), new Vector2(480, 26), Panel);
            testLabel = Label(testBox.transform, 15, TextAnchor.MiddleCenter, new Color(1f, 0.85f, 0.5f));
            (promptBox, prompt) = Bubble("Prompt", new Vector2(0.5f, 0.5f), new Vector2(0, -90), 24);
            (toastBox, toast) = Bubble("Toast", new Vector2(0.5f, 1), new Vector2(0, -194), 22); // сверху: внизу рука с инструментом

            (hintBox, hint) = Bubble("Hint", new Vector2(0.5f, 1), new Vector2(0, -128), 19);

            debugBox = Box("Debug", canvas, new Vector2(0, 1), new Vector2(200, -186), new Vector2(380, 148), Panel).gameObject;
            debug = Label(debugBox.transform, 17, TextAnchor.UpperLeft, Cream);
            debug.rectTransform.offsetMin = new Vector2(12, 8);
            debug.rectTransform.offsetMax = new Vector2(-12, -8);
            debugBox.SetActive(false);

            var shade = Rect("Menu", over, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero);
            shade.gameObject.AddComponent<Image>().color = Shade;
            menu = shade.gameObject;
            var panel = Box("Panel", menu.transform, Center, Vector2.zero, new Vector2(660, 690), Panel).transform;
            title = Line(panel, 228, 60, 44, Cream);
            play = MakeButton(panel, 148, 380, 64, Accent, 28, out playText, session.RequestPlay);
            lockHint = Line(panel, 98, 28, 18, new Color(1f, 0.78f, 0.45f));
            void Item(string key, Color color, Func<bool> visible, Action click) =>
                entries.Add(new Entry { Key = key, Visible = visible, Rect = (RectTransform)Ui.Button(key, panel, font, Vector2.zero, new Vector2(420, 44), color, 20, click, out var text).transform, Text = text });
            bool Fresh() => !session.Started;
            Item("menu.save_set_aside", Accent, () => root.SaveProtected, root.SetAsideAndSave);
            Item("menu.new_game", Muted, () => Fresh() && (root.Farm.Ended || root.Farm.State.FactGrams > 0), NewGame);
            Item("menu.settings", Muted, () => true, settings.Open);
            Item("menu.gallery", Muted, Fresh, story.OpenGallery);
            Item("menu.credits", Muted, Fresh, story.OpenCredits);
            Item("menu.save", Muted, () => session.Started && !root.SaveProtected, root.Save);
            Item("menu.main", Muted, () => session.Started, () => { root.Save(); root.Restart(); });
#if !UNITY_WEBGL
            Item("menu.quit", Muted, () => true, () => { root.Save(); Application.Quit(); });
#endif
            status = Line(panel, -264, 44, 17, Cream);
            controls = Line(panel, -312, 56, 16, new Color(0.86f, 0.80f, 0.70f));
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

        Text Stat(string name, Vector2 anchor, Vector2 pos, float width, float height = 40) =>
            Label(Box(name, playHud.transform, anchor, pos, new Vector2(width, height), new Color(0.16f, 0.13f, 0.10f, 0.82f)).transform, 20, TextAnchor.MiddleCenter, Cream);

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
    }
}
