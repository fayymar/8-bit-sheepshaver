using System;
using System.Collections.Generic;
using System.Linq;
using Strigal.Core;
using Strigal.Economy;
using Strigal.Gameplay;
using UnityEngine;
using UnityEngine.UI;

namespace Strigal.UI
{
    /// <summary>
    /// Экран магазина: слева все улучшения сразу, справа выбранное — значения, все уровни, цена и точная причина отказа.
    /// Причина всегда написана словами, цвет только повторяет её.
    /// </summary>
    public sealed class ShopScreen : MonoBehaviour
    {
        static readonly Color Panel = new Color(0.16f, 0.13f, 0.10f, 0.97f), Card = new Color(0.27f, 0.22f, 0.17f), Cream = new Color(0.98f, 0.94f, 0.85f);
        static readonly Color Accent = new Color(0.80f, 0.45f, 0.22f), Muted = new Color(0.36f, 0.30f, 0.24f), Soft = new Color(0.80f, 0.74f, 0.64f);
        static readonly Color CanBuy = new Color(0.62f, 0.88f, 0.52f), Done = new Color(0.60f, 0.78f, 0.95f), Short = new Color(1f, 0.78f, 0.45f);
        static readonly Vector2 Center = new Vector2(0.5f, 0.5f);
        const float CardWidth = 134, CardHeight = 74, Step = 138;

        public GameRoot root;
        public PlaySession session;
        public Font font;

        sealed class Tile { public string Id; public Image Box; public Text Name, State; public Button Button; }
        readonly List<Tile> tiles = new List<Tile>();
        readonly List<(Text text, string key)> headers = new List<(Text, string)>();
        GameObject screen;
        Text title, wallet, heading, about, values, levels, reason, buyText, closeText;
        Button buy;
        Image buyBox;
        AudioSource sound;
        AudioClip bought;

        public string Selected { get; private set; }
        public bool Visible => screen.activeSelf;
        public string ReasonText => reason.text;
        public RectTransform BuyButton => buyBox.rectTransform;
        public RectTransform CardOf(string id) => tiles.First(t => t.Id == id).Box.rectTransform;

        void Start()
        {
            Selected = root.Farm.Balance.Catalog.Nodes[0].Id;
            Build();
            sound = gameObject.AddComponent<AudioSource>();
            sound.playOnAwake = false;
            bought = Chime();
            session.Changed += OnSession;
            OnSession();
        }

        void OnDestroy() { session.Changed -= OnSession; if (bought != null) Destroy(bought); }
        void OnSession() => screen.SetActive(session.State == PlayState.Browsing && session.Screen == "shop");

        static AudioClip Chime()
        {
            const int rate = 22050;
            var data = new float[rate / 4];
            for (var i = 0; i < data.Length; i++)
            {
                var t = i / (float)rate;
                data[i] = (Mathf.Sin(t * 660 * Mathf.PI * 2) * Mathf.Exp(-t * 18) + (t > 0.07f ? Mathf.Sin(t * 990 * Mathf.PI * 2) * Mathf.Exp(-(t - 0.07f) * 16) : 0)) * 0.22f;
            }
            var clip = AudioClip.Create("Bought", data.Length, 1, rate, false);
            clip.SetData(data, 0);
            return clip;
        }

        void Select(string id) => Selected = id;

        void Buy()
        {
            if (root.Farm.TryBuy(Selected) != ShopBlock.None) return;
            sound.PlayOneShot(bought, GameSettings.Effects);
            root.Save();
        }

        void Update()
        {
            if (!screen.activeSelf) return;
            var t = root.Text;
            var shop = root.Farm.Shop;
            title.text = t["station.shop_main.name"];
            wallet.text = t.Format("shop.wallet", root.Data.Coins, shop.PlanNumber, t["plan." + root.Farm.Plan.Id]);
            closeText.text = t["shop.close"];
            foreach (var h in headers) h.text.text = t[h.key];
            foreach (var tile in tiles)
            {
                var node = root.Farm.Balance.Catalog[tile.Id];
                var block = shop.Check(tile.Id);
                var level = shop.Level(tile.Id);
                tile.Name.text = Name(tile.Id);
                tile.State.text = (node.Levels.Count > 1 ? level + "/" + node.Levels.Count + " · " : "") + (block switch
                {
                    ShopBlock.SoldOut => t["shop.card.owned"],
                    ShopBlock.NotReady => t["shop.card.later"],
                    ShopBlock.Plan => t.Format("shop.card.plan", node.Levels[(int)level].Plan),
                    ShopBlock.Requirement => t["shop.card.requirement"],
                    ShopBlock.PenFull => t["shop.card.pen"],
                    _ => t.Format("shop.card.cost", node.Levels[(int)level].CostCoins),
                });
                tile.State.color = tile.Id == Selected ? Cream : ColorOf(block);
                tile.Box.color = tile.Id == Selected ? Accent : Card;
            }
            Details();
        }

        static Color ColorOf(ShopBlock block) => block == ShopBlock.None ? CanBuy : block == ShopBlock.SoldOut ? Done : block == ShopBlock.Coins ? Short : Soft;
        string Name(string id) => root.Text[(ToolIds.All.Contains(id) ? "tool." : "upgrade.") + id];

        void Details()
        {
            var t = root.Text;
            var shop = root.Farm.Shop;
            var node = root.Farm.Balance.Catalog[Selected];
            var level = shop.Level(Selected);
            var block = shop.Check(Selected);
            heading.text = Name(Selected);
            about.text = t["about." + (ToolIds.All.Contains(Selected) ? "tool" : Selected)];
            var now = Value(node, node.ValueAt(level));
            values.text = level >= node.Levels.Count ? t.Format("shop.now", now) : t.Format("shop.now_next", now, Value(node, node.Levels[(int)level].Value));
            levels.text = Levels(node, level);
            reason.text = Reason(node, level, block);
            reason.color = ColorOf(block);
            buy.interactable = block == ShopBlock.None;
            buyBox.color = block == ShopBlock.None ? Accent : Muted;
            buyText.text = level >= node.Levels.Count ? t["shop.card.owned"] : t.Format("shop.buy", node.Levels[(int)level].CostCoins);
        }

        string Levels(CatalogNode node, long level)
        {
            var t = root.Text;
            // длинный ряд одинаковых покупок показывается краями
            var rows = node.Levels.Count <= 16 ? Enumerable.Range(0, node.Levels.Count)
                : Enumerable.Range((int)Math.Min(level, node.Levels.Count - 6), 5).Append(node.Levels.Count - 1);
            return string.Join("\n", rows.Select(i =>
            {
                var l = node.Levels[i];
                var line = t.Format("shop.level", i + 1, Value(node, l.Value), l.CostCoins, l.Plan);
                return (i < level ? "<color=#99C7F2>" + line + " · " + t["shop.level.owned"] + "</color>" : i == level ? "<color=#FFC773>" + line + "</color>" : line);
            }));
        }

        string Value(CatalogNode node, long value)
        {
            var t = root.Text;
            switch (node.Unit)
            {
                case "owned": return t[value > 0 ? "unit.yes" : "unit.no"];
                case "grams": return t.Format("unit.kg", value / 1000);
                case "ms": return t.Format("unit.seconds", value / 1000);
                case "permille": return t.Format("unit.percent", value / 10);
                case "percent": return "+" + t.Format("unit.percent", value);
                case "perMinute": return t.Format("unit.per_minute", value);
                default: return value.ToString();
            }
        }

        string Reason(CatalogNode node, long level, ShopBlock block)
        {
            var t = root.Text;
            switch (block)
            {
                case ShopBlock.SoldOut: return t["shop.why.owned"];
                case ShopBlock.NotReady: return t["shop.why.later"];
                case ShopBlock.Plan:
                    var plan = node.Levels[(int)level].Plan;
                    return t.Format("shop.why.plan", plan, t["plan." + root.Farm.Balance.Plans.Plans[(int)plan - 1].Id]);
                case ShopBlock.Requirement:
                    var q = root.Farm.Shop.MissingRequirement(node.Id).Value;
                    return t.Format(root.Farm.Balance.Catalog[q.Id].Levels.Count > 1 ? "shop.why.requirement_level" : "shop.why.requirement", Name(q.Id), q.Level);
                case ShopBlock.PenFull: return t.Format("shop.why.pen", root.Farm.Shop.Value(UpgradeIds.Pen));
                case ShopBlock.Coins: return t.Format("shop.why.coins", node.Levels[(int)level].CostCoins - root.Data.Coins, root.Data.Coins);
                default: return t["shop.why.ok"];
            }
        }

        // ---------- построение ----------

        void Build()
        {
            var go = new GameObject("ShopCanvas", typeof(Canvas), typeof(CanvasScaler), typeof(GraphicRaycaster));
            go.transform.SetParent(transform, false);
            var canvas = go.GetComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            canvas.sortingOrder = 1;
            canvas.pixelPerfect = true; // в маленьком окне надписи иначе смазываются
            var scaler = go.GetComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(1280, 720);
            scaler.screenMatchMode = CanvasScaler.ScreenMatchMode.Expand;
            screen = go;

            var p = Box("Panel", go.transform, Vector2.zero, new Vector2(1264, 704), Panel).transform;
            title = Label(p, new Vector2(-520, 328), new Vector2(200, 36), 26, TextAnchor.MiddleLeft, Cream);
            wallet = Label(p, new Vector2(-105, 328), new Vector2(610, 36), 19, TextAnchor.MiddleLeft, Cream);
            var close = Box("Close", p, new Vector2(516, 326), new Vector2(220, 38), Muted);
            Click(close, session.CloseScreen);
            closeText = Label(close.transform, Vector2.zero, new Vector2(216, 36), 17, TextAnchor.MiddleCenter, Cream);

            Rows(p);

            var side = Box("Details", p, new Vector2(420, -20), new Vector2(412, 640), Card).transform;
            heading = Label(side, new Vector2(0, 292), new Vector2(388, 40), 22, TextAnchor.MiddleLeft, Cream);
            about = Label(side, new Vector2(0, 238), new Vector2(388, 64), 16, TextAnchor.UpperLeft, Soft);
            values = Label(side, new Vector2(0, 180), new Vector2(388, 44), 18, TextAnchor.MiddleLeft, Cream);
            levels = Label(side, new Vector2(0, -20), new Vector2(388, 340), 15, TextAnchor.UpperLeft, Cream);
            levels.supportRichText = true;
            reason = Label(side, new Vector2(0, -226), new Vector2(388, 66), 17, TextAnchor.MiddleLeft, Cream);
            buyBox = Box("Buy", side, new Vector2(0, -286), new Vector2(388, 52), Accent);
            buy = Click(buyBox, Buy);
            buyText = Label(buyBox.transform, Vector2.zero, new Vector2(380, 48), 21, TextAnchor.MiddleCenter, Cream);
        }

        /// <summary>Каждая категория начинается с заголовка; в одной строке помещается шесть карточек.</summary>
        void Rows(Transform p)
        {
            var nodes = root.Farm.Balance.Catalog.Nodes;
            float y = 292;
            foreach (var row in new[] { new[] { "tools" }, new[] { "shearing", "equipment" }, new[] { "character", "herd" }, new[] { "automation" }, new[] { "pet" } })
            {
                var column = 0;
                foreach (var category in row)
                {
                    headers.Add((Label(p, new Vector2(-556 + column * Step + 130, y), new Vector2(390, 20), 15, TextAnchor.MiddleLeft, Soft), "category." + category));
                    foreach (var node in nodes.Where(n => n.Category == category))
                    {
                        if (column == 6) { column = 0; y -= CardHeight + 4; }
                        AddTile(p, node.Id, new Vector2(-556 + column++ * Step, y - 12 - CardHeight / 2));
                    }
                }
                y -= CardHeight + 28;
            }
        }

        void AddTile(Transform p, string id, Vector2 at)
        {
            var tile = new Tile { Id = id, Box = Box("Card_" + id, p, at, new Vector2(CardWidth, CardHeight), Card) };
            tile.Button = Click(tile.Box, () => Select(id));
            tile.Name = Label(tile.Box.transform, new Vector2(0, 12), new Vector2(CardWidth - 4, 44), 13, TextAnchor.MiddleCenter, Cream);
            tile.State = Label(tile.Box.transform, new Vector2(0, -23), new Vector2(CardWidth - 6, 22), 14, TextAnchor.MiddleCenter, Cream);
            tiles.Add(tile);
        }

        static Image Box(string name, Transform parent, Vector2 pos, Vector2 size, Color color)
        {
            var r = new GameObject(name, typeof(RectTransform), typeof(Image)).GetComponent<RectTransform>();
            r.SetParent(parent, false);
            r.anchorMin = r.anchorMax = Center;
            r.anchoredPosition = pos;
            r.sizeDelta = size;
            var image = r.GetComponent<Image>();
            image.color = color;
            return image;
        }

        static Button Click(Image box, Action action)
        {
            var b = box.gameObject.AddComponent<Button>();
            // без навигации: пробел и Enter не должны покупать
            b.navigation = new Navigation { mode = Navigation.Mode.None };
            var colors = b.colors;
            colors.disabledColor = Color.white;
            b.colors = colors;
            b.onClick.AddListener(() => action());
            return b;
        }

        Text Label(Transform parent, Vector2 pos, Vector2 size, int fontSize, TextAnchor align, Color color)
        {
            var r = new GameObject("Text", typeof(RectTransform), typeof(Text)).GetComponent<RectTransform>();
            r.SetParent(parent, false);
            r.anchorMin = r.anchorMax = Center;
            r.anchoredPosition = pos;
            r.sizeDelta = size;
            var text = r.GetComponent<Text>();
            text.font = font; text.fontSize = fontSize; text.alignment = align; text.color = color; text.raycastTarget = false; text.supportRichText = false;
            text.verticalOverflow = VerticalWrapMode.Truncate;
            return text;
        }
    }
}
