using System;
using UnityEngine;
using UnityEngine.UI;

namespace Strigal.UI
{
    /// <summary>Общие цвета и сборка простых экранов кодом: холст, плашка, надпись, кнопка.</summary>
    static class Ui
    {
        public static readonly Color Panel = new Color(0.16f, 0.13f, 0.10f, 0.97f), Card = new Color(0.27f, 0.22f, 0.17f), Cream = new Color(0.98f, 0.94f, 0.85f);
        public static readonly Color Accent = new Color(0.80f, 0.45f, 0.22f), Muted = new Color(0.36f, 0.30f, 0.24f), Soft = new Color(0.80f, 0.74f, 0.64f), Danger = new Color(0.62f, 0.20f, 0.16f);
        static readonly Vector2 Center = new Vector2(0.5f, 0.5f);

        public static GameObject Canvas(string name, Transform parent, int order)
        {
            var go = new GameObject(name, typeof(Canvas), typeof(CanvasScaler), typeof(GraphicRaycaster));
            go.transform.SetParent(parent, false);
            var canvas = go.GetComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            canvas.sortingOrder = order;
            canvas.pixelPerfect = true; // в маленьком окне надписи иначе смазываются
            var scaler = go.GetComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(1280, 720);
            scaler.screenMatchMode = CanvasScaler.ScreenMatchMode.Expand;
            return go;
        }

        public static RectTransform Rect(string name, Transform parent, Vector2 min, Vector2 max, Vector2 pos, Vector2 size)
        {
            var r = new GameObject(name, typeof(RectTransform)).GetComponent<RectTransform>();
            r.SetParent(parent, false);
            r.anchorMin = min; r.anchorMax = max; r.anchoredPosition = pos; r.sizeDelta = size;
            return r;
        }

        /// <summary>На весь экран.</summary>
        public static Image Cover(string name, Transform parent, Color color)
        {
            var image = Rect(name, parent, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero).gameObject.AddComponent<Image>();
            image.color = color;
            return image;
        }

        public static Image Box(string name, Transform parent, Vector2 pos, Vector2 size, Color color) => Box(name, parent, Center, pos, size, color);
        public static Image Box(string name, Transform parent, Vector2 anchor, Vector2 pos, Vector2 size, Color color)
        {
            var image = Rect(name, parent, anchor, anchor, pos, size).gameObject.AddComponent<Image>();
            image.color = color;
            return image;
        }

        public static Text Label(Transform parent, Font font, Vector2 pos, Vector2 size, int fontSize, TextAnchor align, Color color)
        {
            var text = Rect("Text", parent, Center, Center, pos, size).gameObject.AddComponent<Text>();
            text.font = font; text.fontSize = fontSize; text.alignment = align; text.color = color; text.raycastTarget = false; text.supportRichText = false;
            text.verticalOverflow = VerticalWrapMode.Truncate;
            return text;
        }

        /// <summary>Кнопка с надписью на всю плашку. Без навигации: Enter и пробел ничего не нажимают.</summary>
        public static Button Button(string name, Transform parent, Font font, Vector2 pos, Vector2 size, Color color, int fontSize, Action click, out Text label)
        {
            var box = Box(name, parent, pos, size, color);
            var b = box.gameObject.AddComponent<Button>();
            b.navigation = new Navigation { mode = Navigation.Mode.None };
            var colors = b.colors;
            colors.disabledColor = new Color(1, 1, 1, 0.45f);
            b.colors = colors;
            b.onClick.AddListener(() => click());
            label = Label(box.transform, font, Vector2.zero, size - new Vector2(16, 6), fontSize, TextAnchor.MiddleCenter, Cream);
            // длинная строка перевода ужимается, но не обрезается
            label.resizeTextForBestFit = true; label.resizeTextMinSize = 12; label.resizeTextMaxSize = fontSize;
            return b;
        }
    }
}
