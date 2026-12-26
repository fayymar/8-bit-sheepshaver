using UnityEngine;

namespace Strigal.Gameplay
{
    /// <summary>
    /// Настройки игрока, кроме языка и чувствительности. Хранятся отдельно от прохождения: новая игра их не меняет.
    /// Громкость источников умножается на Effects или Music, общая громкость — на весь звук сразу.
    /// </summary>
    public static class GameSettings
    {
        public const int MinHud = 80, MaxHud = 120, HudStep = 10;
        public static float Master { get; private set; } = 1;
        public static float Effects { get; private set; } = 1;
        public static float Music { get; private set; } = 0.6f;
        /// <summary>0 — низкое, 1 — среднее, 2 — высокое.</summary>
        public static int Quality { get; private set; } = 2;
        /// <summary>Размер надписей во время игры, проценты.</summary>
        public static int Hud { get; private set; } = 100;
        public static bool Hints { get; private set; } = true;

        const string Prefix = "strigal.";
        public static void Load()
        {
            Master = Volume("master", 1); Effects = Volume("effects", 1); Music = Volume("music", 0.6f);
            Quality = Mathf.Clamp(PlayerPrefs.GetInt(Prefix + "quality", 2), 0, 2);
            Hud = Mathf.Clamp(PlayerPrefs.GetInt(Prefix + "hud", 100) / HudStep * HudStep, MinHud, MaxHud);
            Hints = PlayerPrefs.GetInt(Prefix + "hints", 1) != 0;
            AudioListener.volume = Master;
        }

        static float Volume(string key, float by)
        {
            var v = PlayerPrefs.GetFloat(Prefix + key, by);
            return v >= 0 && v <= 1 ? v : by; // сюда же попадает NaN
        }
        static float Put(string key, float v) { v = Mathf.Clamp01(v); PlayerPrefs.SetFloat(Prefix + key, v); return v; }
        static int Put(string key, int v) { PlayerPrefs.SetInt(Prefix + key, v); return v; }

        public static void SetMaster(float v) => AudioListener.volume = Master = Put("master", v);
        public static void SetEffects(float v) => Effects = Put("effects", v);
        public static void SetMusic(float v) => Music = Put("music", v);
        public static void SetQuality(int v) => Quality = Put("quality", Mathf.Clamp(v, 0, 2));
        public static void SetHud(int v) => Hud = Put("hud", Mathf.Clamp(v, MinHud, MaxHud));
        public static void SetHints(bool on) { Hints = on; Put("hints", on ? 1 : 0); }
    }
}
