using System;
using System.Collections.Generic;
using System.Linq;
using Strigal.Core;
using Strigal.Economy;
using Strigal.Gameplay;
using Strigal.World;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.UI;

namespace Strigal.UI
{
    /// <summary>
    /// Почта, документы помещения №7, подтверждение финала, эпилог, титры и галерея финалов.
    /// Здесь только показ: какие действия доступны, решает Farm, финал записывает GameRoot.
    /// Секретный финал до открытия не называется нигде, включая галерею.
    /// </summary>
    public sealed class StoryScreen : MonoBehaviour
    {
        public const string MailScreen = "mail", RoomScreen = "room";
        const int Rows = 15, Options = 5, Captions = 3;
        /// <summary>Места съёмки трёх кадров каждого эпилога.</summary>
        static readonly Dictionary<string, string[]> Frames = new Dictionary<string, string[]>
        {
            [EndingIds.Positive] = new[] { "terminal", "machine", "road" },
            [EndingIds.Neutral] = new[] { "terminal", "road", "farm" },
            [EndingIds.Negative] = new[] { "machine", "farm", "door" },
            [EndingIds.Stay] = new[] { "switch", "evening", "bench" },
            [EndingIds.Secret] = new[] { "desk", "pair", "bench_socks" },
        };

        public GameRoot root;
        public PlaySession session;
        public StoryStage stage;
        public Font font;

        // почта
        GameObject mail;
        Text mailTitle, mailClose, letterHead, letterText;
        readonly List<(Image box, Text text)> rows = new List<(Image, Text)>();
        string openLetter;
        // документы
        GameObject document;
        Text docTitle, docText;
        readonly List<(Button button, Image box, Text text)> options = new List<(Button, Image, Text)>();
        readonly List<(string key, Action act)> shown = new List<(string, Action)>();
        // эпилог, титры, галерея
        GameObject epilogue, credits, gallery;
        Text caption, next, creditsTitle, creditsText, creditsBack, galleryTitle, galleryBack;
        RectTransform creditsBody;
        readonly List<(Text name, Text about, Button watch, Text watchText)> endings = new List<(Text, Text, Button, Text)>();
        string playing;
        int frame;
        bool replay, finished;

        /// <summary>Что сейчас на экране: mail, room, epilogue, credits, gallery или пусто.</summary>
        public string Showing => mail.activeSelf ? "mail" : document.activeSelf ? "room" : epilogue.activeSelf ? "epilogue" : credits.activeSelf ? "credits" : gallery.activeSelf ? "gallery" : "";
        /// <summary>Экран закрывает собой меню.</summary>
        public bool CoversMenu => epilogue.activeSelf || credits.activeSelf || gallery.activeSelf;
        public string Playing => playing;
        public int Frame => frame;
        public string DocumentText => docText.text;
        public IEnumerable<string> OptionKeys => shown.Select(o => o.key);
        public RectTransform OptionRect(string key) => options[shown.FindIndex(o => o.key == key)].box.rectTransform;
        public RectTransform NextRect { get; private set; }
        /// <summary>Сколько пикселей титров ещё ниже окна: ноль, когда виден самый конец.</summary>
        public float CreditsLeft => Mathf.Max(0, creditsText.preferredHeight - 520) - creditsBody.anchoredPosition.y;
        /// <summary>Видна ли сейчас в окне титров строка с этими словами.</summary>
        public bool CreditsShow(string words)
        {
            var at = creditsText.text.IndexOf(words, System.StringComparison.Ordinal);
            if (at < 0 || !CreditsDrawn) return false;
            var lines = creditsText.cachedTextGenerator.lines;
            var n = 0;
            while (n + 1 < lines.Count && lines[n + 1].startCharIdx <= at) n++;
            var y = -lines[n].topY / creditsText.pixelsPerUnit - creditsBody.anchoredPosition.y;
            return at < creditsText.cachedTextGenerator.characterCountVisible && y >= 0 && y < 510;
        }
        /// <summary>Титры открыты и текст действительно рисуется, а не спрятан маской.</summary>
        public bool CreditsDrawn => credits.activeInHierarchy && !creditsText.canvasRenderer.cull && creditsText.rectTransform.rect.height > 200;
        public RectTransform CreditsBackRect { get; private set; }
        public event Action MenuChanged;

        void Awake() => Build();

        void Start()
        {
            root.Bus.Subscribe<DocumentOpened>(e => { session.OpenScreen(RoomScreen); if (session.State == PlayState.Browsing) Document(e.Id); });
            session.Changed += OnSession;
            session.Blocked = root.Farm.Ended;
        }
        void OnDestroy() => session.Changed -= OnSession;

        void OnSession()
        {
            var browsing = session.State == PlayState.Browsing;
            if (!browsing || session.Screen != RoomScreen) document.SetActive(false);
            var post = browsing && session.Screen == MailScreen;
            if (post && !mail.activeSelf) OpenMail();
            mail.SetActive(post);
        }

        void Update()
        {
            if (CoversMenu && Keyboard.current != null)
            {
                var k = Keyboard.current;
                if (epilogue.activeSelf && k.spaceKey.wasPressedThisFrame) Next();
                else if (credits.activeSelf && k.escapeKey.wasPressedThisFrame) CloseCredits();
                else if (gallery.activeSelf && k.escapeKey.wasPressedThisFrame) CloseGallery();
            }
            if (credits.activeSelf)
            {
                var wheel = Mouse.current != null ? Mouse.current.scroll.ReadValue().y : 0;
                var y = creditsBody.anchoredPosition.y + 24 * Time.unscaledDeltaTime - Mathf.Clamp(wheel, -1, 1) * 60;
                creditsBody.anchoredPosition = new Vector2(0, Mathf.Clamp(y, 0, Mathf.Max(0, creditsText.preferredHeight - 520)));
            }
        }

        // ---------- почта ----------

        void OpenMail()
        {
            var t = root.Text;
            mailTitle.text = t["mail.title"];
            mailClose.text = t["mail.close"];
            // сразу открыто первое непрочитанное, иначе последнее
            var list = root.Farm.Mail.ToList();
            Open((list.FirstOrDefault(l => !root.Farm.IsRead(l)) ?? list[list.Count - 1]).Id);
        }

        public void Open(string id)
        {
            var letter = Letters.All.First(l => l.Id == id);
            openLetter = id;
            if (root.Farm.Read(letter)) root.SaveSoon();
            var t = root.Text;
            letterHead.text = t["letter." + id + ".title"] + "\n" + t.Format("mail.from", t["letter." + id + ".from"]);
            letterText.text = t["letter." + id + ".text"];
            var list = root.Farm.Mail.ToList();
            for (var i = 0; i < rows.Count; i++)
            {
                rows[i].box.gameObject.SetActive(i < list.Count);
                if (i >= list.Count) continue;
                var l = list[i];
                rows[i].text.text = (root.Farm.IsRead(l) ? "" : "● ") + t["letter." + l.Id + ".title"];
                rows[i].box.color = l.Id == openLetter ? Ui.Accent : Ui.Card;
            }
        }

        // ---------- помещение №7 ----------

        void Show(string title, string text, params (string key, Action act)[] list)
        {
            document.SetActive(true);
            docTitle.text = root.Text[title];
            docText.text = text;
            shown.Clear();
            shown.AddRange(list);
            for (var i = 0; i < options.Count; i++)
            {
                options[i].box.gameObject.SetActive(i < shown.Count);
                if (i >= shown.Count) continue;
                options[i].text.text = root.Text[shown[i].key];
                options[i].box.color = shown[i].key == "room.confirm.yes" ? Ui.Danger : shown[i].key.EndsWith(".back") ? Ui.Muted : Ui.Accent;
                // последний вариант всегда внизу, остальные над ним по порядку
                options[i].box.rectTransform.anchoredPosition = new Vector2(0, -298 + (shown.Count - 1 - i) * 52);
            }
        }

        void Document(string station)
        {
            switch (station)
            {
                case RoomIds.Terminal: Terminal(); break;
                case RoomIds.Desk: Desk(); break;
                case RoomIds.Machine: Machine(); break;
                case RoomIds.Switch: Switch(); break;
            }
        }

        (string, Action) Away => ("room.leave.back", session.CloseScreen);

        void Terminal()
        {
            var t = root.Text;
            var list = new List<(string, Action)>
            {
                ("room.terminal.neutral", () => Confirm(EndingIds.Neutral, Terminal)),
                ("room.terminal.negative", () => Confirm(EndingIds.Negative, Terminal)),
                ("room.terminal.report", () => Report(Terminal, true)),
            };
            // сверка появляется, только когда оригинал уже прочитан
            if (root.Farm.Did(RoomSteps.Original) && !root.Farm.Did(RoomSteps.Units)) list.Add(("room.terminal.compare", Compare));
            list.Add(Away);
            Show("room.terminal.title", t["room.terminal.text"] + (root.Farm.Did(RoomSteps.Units) ? "\n" + t["room.terminal.fixed"] : ""), list.ToArray());
        }

        void Report(Action back, bool canStop)
        {
            if (root.Farm.ReadReport()) root.Save();
            if (canStop) Show("room.report.title", root.Text["room.report.text"], ("room.report.stop", () => Confirm(EndingIds.Positive, () => Report(back, true))), ("room.back", back));
            else Show("room.report.title", root.Text["room.report.text"], ("room.back", back));
        }

        void Compare() => Show("room.compare.title", root.Text["room.compare.text"],
            ("room.compare.fix", () => { if (root.Farm.FixUnits()) root.Save(); Terminal(); }), ("room.back", Terminal));

        void Desk() => Show("room.desk.title", root.Text["room.desk.text"],
            ("room.desk.report", () => Report(Desk, false)), ("room.desk.drawer", Original), Away);

        void Original()
        {
            if (root.Farm.ReadOriginal()) root.Save();
            Show("room.original.title", root.Text["room.original.text"], ("room.original.back", Desk));
        }

        void Machine()
        {
            if (root.Farm.Did(RoomSteps.Units)) Show("room.machine.title", root.Text["room.machine.fixed"], ("room.machine.make", () => Confirm(EndingIds.Secret, Machine)), Away);
            else Show("room.machine.title", root.Text["room.machine.text"], Away);
        }

        void Switch() => Show("room.switch.title", root.Text["room.switch.text"], ("room.switch.stay", () => Confirm(EndingIds.Stay, Switch)), Away);

        void Confirm(string ending, Action back) => Show("room.confirm.title", root.Text["room.confirm.text"],
            ("room.confirm.yes", () => { if (root.Finish(ending)) Play(ending, false); }), ("room.confirm.back", back));

        // ---------- эпилог, титры, галерея ----------

        /// <summary>Эпилог. После настоящего финала за ним идут титры и главное меню, при просмотре из галереи — снова галерея.</summary>
        public void Play(string ending, bool fromGallery)
        {
            replay = fromGallery;
            finished |= !fromGallery;
            session.Blocked = true;
            session.Pause();
            document.SetActive(false);
            gallery.SetActive(false);
            epilogue.SetActive(true);
            playing = ending;
            frame = -1;
            Next();
            MenuChanged?.Invoke();
        }

        public void Next()
        {
            if (++frame < Captions)
            {
                stage.Show(Frames[playing][frame]);
                var dog = replay ? root.Meta.LastDog : root.Farm.Shop.Level(UpgradeIds.Dog) > 0;
                caption.text = root.Text.Format("ending." + playing + "." + (frame + 1), dog ? root.Text["ending.dog"] : "");
                next.text = root.Text["ending.next"];
                return;
            }
            epilogue.SetActive(false);
            stage.Hide();
            playing = null;
            if (replay) { session.Blocked = root.Farm.Ended; OpenGallery(); }
            else OpenCredits();
        }

        public void OpenCredits()
        {
            var t = root.Text;
            creditsTitle.text = t["credits.title"];
            creditsBack.text = t["credits.back"];
            creditsText.text = t["credits.intro"] + "\n\n" + Resources.Load<TextAsset>("Credits").text;
            creditsBody.anchoredPosition = Vector2.zero;
            // у текста нулевой высоты маска окна прячет его целиком
            creditsText.rectTransform.sizeDelta = new Vector2(1080, creditsText.preferredHeight);
            credits.SetActive(true);
            MenuChanged?.Invoke();
        }

        void CloseCredits()
        {
            // после финала меню открывается заново, уже с законченным прохождением
            if (finished) { root.Restart(); return; }
            credits.SetActive(false);
            MenuChanged?.Invoke();
        }

        public void OpenGallery()
        {
            var t = root.Text;
            galleryTitle.text = t.Format("gallery.title", root.Meta.Endings.Count, EndingIds.All.Count);
            galleryBack.text = t["gallery.back"];
            for (var i = 0; i < endings.Count; i++)
            {
                var id = EndingIds.All[i];
                var open = root.Meta.Endings.Contains(id);
                endings[i].name.text = open ? t["ending." + id + ".name"] : "???";
                endings[i].about.text = open ? t["ending." + id + ".about"] : t["gallery.closed"];
                endings[i].watch.gameObject.SetActive(open);
                endings[i].watchText.text = t["gallery.watch"];
            }
            gallery.SetActive(true);
            MenuChanged?.Invoke();
        }

        void CloseGallery() { gallery.SetActive(false); MenuChanged?.Invoke(); }

        // ---------- построение ----------

        void Build()
        {
            var canvas = Ui.Canvas("StoryCanvas", transform, 2).transform;

            mail = Ui.Box("Mail", canvas, Vector2.zero, new Vector2(1120, 660), Ui.Panel).gameObject;
            mailTitle = Ui.Label(mail.transform, font, new Vector2(-300, 300), new Vector2(480, 40), 26, TextAnchor.MiddleLeft, Ui.Cream);
            Ui.Button("Close", mail.transform, font, new Vector2(430, 300), new Vector2(230, 38), Ui.Muted, 17, session.CloseScreen, out mailClose);
            for (var i = 0; i < Rows; i++)
            {
                var n = i;
                var box = Ui.Box("Row", mail.transform, new Vector2(-370, 255 - i * 40), new Vector2(350, 36), Ui.Card);
                var button = box.gameObject.AddComponent<Button>();
                button.navigation = new Navigation { mode = Navigation.Mode.None };
                button.onClick.AddListener(() => Open(root.Farm.Mail.ElementAt(n).Id));
                rows.Add((box, Ui.Label(box.transform, font, Vector2.zero, new Vector2(330, 32), 16, TextAnchor.MiddleLeft, Ui.Cream)));
            }
            var paper = Ui.Box("Paper", mail.transform, new Vector2(185, -30), new Vector2(720, 580), Ui.Card).transform;
            letterHead = Ui.Label(paper, font, new Vector2(0, 238), new Vector2(670, 70), 22, TextAnchor.UpperLeft, Ui.Cream);
            letterText = Ui.Label(paper, font, new Vector2(0, -45), new Vector2(670, 460), 20, TextAnchor.UpperLeft, Ui.Cream);
            letterText.lineSpacing = 1.2f;

            document = Ui.Box("Document", canvas, Vector2.zero, new Vector2(860, 660), Ui.Panel).gameObject;
            docTitle = Ui.Label(document.transform, font, new Vector2(0, 298), new Vector2(800, 40), 26, TextAnchor.MiddleCenter, Ui.Cream);
            docText = Ui.Label(document.transform, font, new Vector2(0, 120), new Vector2(740, 290), 20, TextAnchor.UpperLeft, Ui.Cream);
            docText.lineSpacing = 1.15f;
            for (var i = 0; i < Options; i++)
            {
                var n = i;
                var b = Ui.Button("Option", document.transform, font, Vector2.zero, new Vector2(760, 46), Ui.Accent, 18, () => shown[n].act(), out var text);
                options.Add((b, b.GetComponent<Image>(), text));
            }

            epilogue = Ui.Rect("Epilogue", canvas, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero).gameObject;
            var bottom = new Vector2(0.5f, 0);
            var band = Ui.Box("Band", epilogue.transform, bottom, new Vector2(0, 110), new Vector2(1180, 170), new Color(0.10f, 0.08f, 0.06f, 0.88f)).transform;
            caption = Ui.Label(band, font, new Vector2(0, 26), new Vector2(1120, 100), 24, TextAnchor.MiddleCenter, Ui.Cream);
            NextRect = (RectTransform)Ui.Button("Next", band, font, new Vector2(0, -54), new Vector2(300, 42), Ui.Accent, 18, Next, out next).transform;

            credits = Ui.Cover("Credits", canvas, new Color(0.10f, 0.08f, 0.06f, 1)).gameObject;
            creditsTitle = Ui.Label(credits.transform, font, new Vector2(0, 320), new Vector2(900, 50), 34, TextAnchor.MiddleCenter, Ui.Cream);
            var window = Ui.Rect("Window", credits.transform, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0, 20), new Vector2(1100, 530));
            window.gameObject.AddComponent<RectMask2D>();
            creditsBody = Ui.Rect("Body", window, new Vector2(0, 1), new Vector2(1, 1), Vector2.zero, Vector2.zero);
            creditsText = Ui.Label(creditsBody, font, Vector2.zero, new Vector2(1080, 0), 17, TextAnchor.UpperCenter, Ui.Cream);
            creditsText.rectTransform.pivot = new Vector2(0.5f, 1);
            creditsText.verticalOverflow = VerticalWrapMode.Overflow;
            CreditsBackRect = (RectTransform)Ui.Button("Back", credits.transform, font, new Vector2(0, -310), new Vector2(320, 48), Ui.Accent, 20, CloseCredits, out creditsBack).transform;

            gallery = Ui.Cover("Gallery", canvas, new Color(0.10f, 0.08f, 0.06f, 1)).gameObject;
            galleryTitle = Ui.Label(gallery.transform, font, new Vector2(0, 310), new Vector2(900, 50), 32, TextAnchor.MiddleCenter, Ui.Cream);
            for (var i = 0; i < EndingIds.All.Count; i++)
            {
                var id = EndingIds.All[i];
                var card = Ui.Box("Ending", gallery.transform, new Vector2(0, 220 - i * 98), new Vector2(920, 88), Ui.Card).transform;
                var name = Ui.Label(card, font, new Vector2(-90, 20), new Vector2(700, 34), 22, TextAnchor.MiddleLeft, Ui.Cream);
                var about = Ui.Label(card, font, new Vector2(-90, -16), new Vector2(700, 40), 16, TextAnchor.MiddleLeft, Ui.Soft);
                var watch = Ui.Button("Watch", card, font, new Vector2(360, 0), new Vector2(170, 44), Ui.Accent, 17, () => Play(id, true), out var watchText);
                endings.Add((name, about, watch, watchText));
            }
            Ui.Button("Back", gallery.transform, font, new Vector2(0, -310), new Vector2(320, 48), Ui.Muted, 20, CloseGallery, out galleryBack);
            foreach (var x in new[] { mail, document, epilogue, credits, gallery }) x.SetActive(false);
        }
    }
}
