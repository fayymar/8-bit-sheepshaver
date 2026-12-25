using System;
using System.IO;
using System.Linq;
using Strigal.Core;
using Strigal.Economy;
using UnityEngine;

namespace Strigal.Gameplay
{
    /// <summary>Общие сервисы сцены: события, язык, настройки, сейв.</summary>
    [DefaultExecutionOrder(-100)]
    public sealed class GameRoot : MonoBehaviour
    {
        const string LanguageKey = "strigal.language", SensitivityKey = "strigal.sensitivity";
        public const float MinSensitivity = 0.2f, MaxSensitivity = 3f;

        /// <summary>Папка сейва для тестов; null — обычная.</summary>
        public static string SaveDirectoryOverride;

        /// <summary>
        /// Проверка инструментов: все шесть сразу, быстрое отрастание, большой мешок. Включается только аргументом -strigalTools
        /// или ?tools=1 в адресе. Начинается с чистого листа и ничего не сохраняет: сейв игрока не читается и не меняется.
        /// </summary>
        public static bool? ToolTestOverride;
        public bool ToolTest { get; private set; }

        public EventBus Bus { get; private set; }
        public Localizer Text { get; private set; }
        public SaveData Data { get; private set; }
        public Farm Farm { get; private set; }
        /// <summary>Ключ строки о состоянии сейва.</summary>
        public string SaveStatusKey { get; private set; }
        public bool SaveProtected { get; private set; }
        public float Sensitivity { get; private set; }
        const float MinSaveInterval = 2f;
        SaveService saves;
        float lastSave = float.NegativeInfinity;
        bool saveWanted;

        void Awake()
        {
            Bus = new EventBus();
            Text = new Localizer(lang => Resources.Load<TextAsset>("Localization/" + lang).text, PlayerPrefs.GetString(LanguageKey, "ru"));
            Sensitivity = Mathf.Clamp(PlayerPrefs.GetFloat(SensitivityKey, 1f), MinSensitivity, MaxSensitivity);
            ToolTest = ToolTestOverride ?? (Array.IndexOf(Environment.GetCommandLineArgs(), "-strigalTools") >= 0
                || (Application.platform == RuntimePlatform.WebGLPlayer && Application.absoluteURL.Contains("tools=1")));
            saves = new SaveService(SaveDirectoryOverride ?? Application.persistentDataPath);
            if (ToolTest) StartToolTest(); else Load();
            Farm = new Farm(Data, BalanceConfig.Parse(Resources.Load<TextAsset>("balance").text, ToolTest));
            Bus.Subscribe<StationUsed>(e => { if (StationIds.All.Contains(e.StationId) && Data.StationsUsed.Add(e.StationId)) Save(); });
        }

        void StartToolTest()
        {
            Data = new SaveData { Coins = 100_000 };
            foreach (var id in ToolIds.All) Data.Tools.Add(id);
            SetStatus("save.test");
        }

        void Load()
        {
            try
            {
                var r = saves.Load();
                Data = r.Data ?? new SaveData();
                SaveProtected = r.Protected;
                SetStatus("save." + r.State);
            }
            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException)
            {
                // файл есть, но прочитать нельзя: не пишем поверх
                Data = new SaveData();
                SaveProtected = true;
                Debug.LogWarning("save read failed: " + e.GetType().Name);
                SetStatus("save.failed");
            }
        }

        /// <summary>Сохранить вскоре: частые события вроде коротких срезов собираются в одну запись.</summary>
        public void SaveSoon() => saveWanted = true;

        void Update() { if (saveWanted && Time.unscaledTime - lastSave >= MinSaveInterval) Save(); }
        void OnApplicationQuit() => Save();

        public void Save()
        {
            saveWanted = false;
            lastSave = Time.unscaledTime;
            if (SaveProtected || ToolTest) return;
            try
            {
                if (!saves.Save(Data)) { SaveProtected = true; SetStatus("save." + saves.Load().State); return; }
            }
            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException)
            {
                Debug.LogWarning("save write failed: " + e.GetType().Name);
                SetStatus("save.failed");
                return;
            }
            SetStatus("save.pending");
            FileSync.Flush(ok => SetStatus(ok ? "save.Ok" : "save.failed"));
        }

        /// <summary>Решение игрока: нечитаемый файл переименовать и снова разрешить запись.</summary>
        public void SetAsideAndSave()
        {
            if (ToolTest) return;
            try { saves.SetAside(); }
            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { SetStatus("save.failed"); return; }
            SaveProtected = false;
            Save();
        }

        void SetStatus(string key) { SaveStatusKey = key; Bus.Publish(new SaveStateChanged()); }

        public void ToggleLanguage()
        {
            Text.SetLanguage(Text.Language == "ru" ? "en" : "ru");
            PlayerPrefs.SetString(LanguageKey, Text.Language);
            PlayerPrefs.Save();
            Bus.Publish(new LanguageChanged());
        }

        public void SetSensitivity(float value)
        {
            Sensitivity = Mathf.Clamp(value, MinSensitivity, MaxSensitivity);
            PlayerPrefs.SetFloat(SensitivityKey, Sensitivity);
        }
    }
}
