using System;
using System.Collections.Generic;
using Strigal.Core;
using Strigal.Gameplay;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.UI;

namespace Strigal.UI
{
    /// <summary>Настройки поверх меню. Всё применяется сразу и сохраняется отдельно от прохождения.</summary>
    public sealed class SettingsScreen : MonoBehaviour
    {
        const float RowHeight = 54, Top = 240;
        public GameRoot root;
        public Font font;
        public Light sun;
        public event Action Changed;

        GameObject screen;
        Text title, back;
        readonly List<(Text label, Func<string> text)> lines = new List<(Text, Func<string>)>();
        float built;

        public bool Visible => screen.activeSelf;

        void Awake() { Build(); ApplyQuality(); }

        void Update() { if (screen.activeSelf && Keyboard.current != null && Keyboard.current.escapeKey.wasPressedThisFrame) Close(); }

        public void Open() { screen.SetActive(true); Refresh(); Changed?.Invoke(); }
        public void Close() { screen.SetActive(false); PlayerPrefs.Save(); Changed?.Invoke(); }

        void Refresh()
        {
            title.text = root.Text["settings.title"];
            back.text = root.Text["settings.back"];
            foreach (var l in lines) l.label.text = l.text();
            Changed?.Invoke();
        }

        /// <summary>Качество: тени, сглаживание и разрешение картинки. Правила игры и число овец от него не зависят.</summary>
        public void ApplyQuality()
        {
            var q = GameSettings.Quality;
            sun.shadows = q == 0 ? LightShadows.None : q == 1 ? LightShadows.Hard : LightShadows.Soft;
            if (!(GraphicsSettings.currentRenderPipeline is UniversalRenderPipelineAsset urp)) return;
            urp.msaaSampleCount = q == 0 ? 1 : q == 1 ? 2 : 4;
            urp.renderScale = q == 0 ? 0.75f : 1;
            urp.shadowDistance = q == 1 ? 30 : 45;
        }

        void OnDestroy()
        {
            // в редакторе это общий файл проекта: вернуть высокое качество
            if (Application.isEditor && GraphicsSettings.currentRenderPipeline is UniversalRenderPipelineAsset urp) { urp.msaaSampleCount = 4; urp.renderScale = 1; urp.shadowDistance = 45; }
        }

        string Percent(string key, float v) => root.Text.Format(key, Mathf.RoundToInt(v * 100));

        void Build()
        {
            screen = Ui.Canvas("SettingsCanvas", transform, 3);
            var t = Ui.Cover("Shade", screen.transform, new Color(0.10f, 0.08f, 0.06f, 0.96f)).transform;
            title = Ui.Label(t, font, new Vector2(0, 310), new Vector2(900, 50), 32, TextAnchor.MiddleCenter, Ui.Cream);
            built = Top;
            Cycle(t, "Language", () => root.Text["menu.language"], root.ToggleLanguage);
            Slide(t, "Sensitivity", () => root.Text.Format("menu.sensitivity", root.Text.Language == "ru" ? root.Sensitivity.ToString("0.0", System.Globalization.CultureInfo.InvariantCulture).Replace(".", ",") : root.Sensitivity.ToString("0.0", System.Globalization.CultureInfo.InvariantCulture)), GameRoot.MinSensitivity, GameRoot.MaxSensitivity, () => root.Sensitivity, root.SetSensitivity);
            Slide(t, "Master", () => Percent("settings.master", GameSettings.Master), 0, 1, () => GameSettings.Master, GameSettings.SetMaster);
            Slide(t, "Effects", () => Percent("settings.effects", GameSettings.Effects), 0, 1, () => GameSettings.Effects, GameSettings.SetEffects);
            Slide(t, "Music", () => Percent("settings.music", GameSettings.Music), 0, 1, () => GameSettings.Music, GameSettings.SetMusic);
            Cycle(t, "Quality", () => root.Text["settings.quality." + GameSettings.Quality], () => { GameSettings.SetQuality((GameSettings.Quality + 1) % 3); ApplyQuality(); });
            Cycle(t, "Hud", () => root.Text.Format("settings.hud", GameSettings.Hud), () => GameSettings.SetHud(GameSettings.Hud >= GameSettings.MaxHud ? GameSettings.MinHud : GameSettings.Hud + GameSettings.HudStep));
            Cycle(t, "Hints", () => root.Text[GameSettings.Hints ? "settings.hints.on" : "settings.hints.off"], () => GameSettings.SetHints(!GameSettings.Hints));
            // временный выбор до решения владельца
            Cycle(t, "Wool", () => root.Text[root.CurlyWool ? "settings.wool.curly" : "settings.wool.plain"], () => root.SetCurlyWool(!root.CurlyWool));
            Ui.Button("Back", t, font, new Vector2(0, -310), new Vector2(320, 48), Ui.Accent, 20, Close, out back);
            screen.SetActive(false);
        }

        void Cycle(Transform t, string name, Func<string> text, Action click)
        {
            Ui.Button(name, t, font, new Vector2(0, built), new Vector2(620, 44), Ui.Muted, 18, () => { click(); Refresh(); }, out var label);
            lines.Add((label, text));
            built -= RowHeight;
        }

        void Slide(Transform t, string name, Func<string> text, float min, float max, Func<float> value, Action<float> set)
        {
            var row = Ui.Box(name, t, new Vector2(0, built), new Vector2(620, 44), Ui.Card).transform;
            lines.Add((Ui.Label(row, font, new Vector2(-140, 0), new Vector2(320, 40), 18, TextAnchor.MiddleLeft, Ui.Cream), text));
            var bar = Ui.Box("Bar", row, new Vector2(165, 0), new Vector2(260, 14), Ui.Muted);
            var area = Ui.Rect("Area", bar.transform, Vector2.zero, Vector2.one, Vector2.zero, new Vector2(-18, 0));
            var handle = Ui.Box("Handle", area, Vector2.zero, new Vector2(18, 14), Ui.Cream);
            var slider = bar.gameObject.AddComponent<Slider>();
            slider.navigation = new Navigation { mode = Navigation.Mode.None };
            slider.targetGraphic = handle;
            slider.handleRect = handle.rectTransform;
            slider.minValue = min;
            slider.maxValue = max;
            slider.SetValueWithoutNotify(value());
            slider.onValueChanged.AddListener(v => { set(v); Refresh(); });
            built -= RowHeight;
        }
    }
}
