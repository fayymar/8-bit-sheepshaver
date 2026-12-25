using System;
using System.IO;
using Strigal.Core;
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

        public EventBus Bus { get; private set; }
        public Localizer Text { get; private set; }
        public SaveData Data { get; private set; }
        /// <summary>Ключ строки о состоянии сейва.</summary>
        public string SaveStatusKey { get; private set; }
        public bool SaveProtected { get; private set; }
        public float Sensitivity { get; private set; }
        SaveService saves;

        void Awake()
        {
            Bus = new EventBus();
            Text = new Localizer(lang => Resources.Load<TextAsset>("Localization/" + lang).text, PlayerPrefs.GetString(LanguageKey, "ru"));
            Sensitivity = Mathf.Clamp(PlayerPrefs.GetFloat(SensitivityKey, 1f), MinSensitivity, MaxSensitivity);
            saves = new SaveService(SaveDirectoryOverride ?? Application.persistentDataPath);
            Load();
            Bus.Subscribe<StationUsed>(e => { if (Data.StationsUsed.Add(e.StationId)) Save(); });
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

        public void Save()
        {
            if (SaveProtected) return;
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
