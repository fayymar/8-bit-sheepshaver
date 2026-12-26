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
        const string LanguageKey = "strigal.language", SensitivityKey = "strigal.sensitivity", CurlyKey = "strigal.curly";
        public const float MinSensitivity = 0.2f, MaxSensitivity = 3f;

        /// <summary>Папка сейва для тестов; null — обычная.</summary>
        public static string SaveDirectoryOverride;

        /// <summary>
        /// Проверка инструментов: все шесть сразу, быстрое отрастание, большой мешок. Включается только аргументом -strigalTools
        /// или ?tools=1 в адресе. Начинается с чистого листа и ничего не сохраняет: сейв игрока не читается и не меняется.
        /// </summary>
        public static bool? ToolTestOverride;
        public bool ToolTest { get; private set; }

        /// <summary>Проверка большого стада: столько овец сразу. Аргумент -strigalHerd N или ?herd=N, сейв игрока не читается и не меняется.</summary>
        public static int? HerdTestOverride;
        public int HerdTest { get; private set; }
        /// <summary>Проверка золота: три инструмента, собака с подачей и две золотые овцы. Аргумент -strigalGold или ?gold=1.</summary>
        public static bool? GoldTestOverride;
        public bool GoldTest { get; private set; }
        /// <summary>Проверка работников: все станции, погонщики и грузчики, 60 овец. Аргумент -strigalCrew или ?crew=1.</summary>
        public static bool? CrewTestOverride;
        /// <summary>Проверка шести планов и двери №7: зачёт подводит к порогам бот. Аргумент -strigalPlans или ?plans=1.</summary>
        public static bool? PlansTestOverride;
        public bool PlansTest { get; private set; }
        public static System.Collections.Generic.Dictionary<string, long> CrewTestUpgrades = FullCrew();
        public bool CrewTest { get; private set; }
        /// <summary>Проверка автоматики: полный цех, ленты и 250 овец без людей. Аргумент -strigalAuto или ?auto=1.</summary>
        public static System.Collections.Generic.Dictionary<string, long> FullAuto() => new System.Collections.Generic.Dictionary<string, long>
        {
            [UpgradeIds.Sheep] = 245, [UpgradeIds.Pen] = 6, [UpgradeIds.Pasture] = 5, [UpgradeIds.Containers] = 3,
            [UpgradeIds.AutoStations] = 16, [UpgradeIds.AutoSpeed] = 4, [UpgradeIds.FeedConveyor] = 4, [UpgradeIds.WoolConveyor] = 3,
        };
        /// <summary>Проверка шести видов фермы: планы и покупки по видам выставляет проверка. Аргумент -strigalLook или ?look=1.</summary>
        public static bool? LookTestOverride;
        public bool LookTest { get; private set; }
        public bool Sandbox => ToolTest || HerdTest > 0 || GoldTest || CrewTest || PlansTest || LookTest || StoryTest || UiTest;
        /// <summary>Проверка меню, настроек и статистики на работающей автоферме. Аргумент -strigalUi или ?ui=1, сейв и настройки игрока не меняются.</summary>
        public bool UiTest { get; private set; }
        /// <summary>Проверка сюжета: все планы закрыты, дверь №7 открыта, сейв и галерея игрока не читаются и не меняются. Аргумент -strigalStory или ?story=1.</summary>
        public static bool? StoryTestOverride;
        public bool StoryTest { get; private set; }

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
        MetaStore metaStore;
        /// <summary>Открытые финалы: общие для всех прохождений.</summary>
        public MetaData Meta { get; private set; }
        float lastSave = float.NegativeInfinity;
        bool saveWanted, restarting;

        void Awake()
        {
            Bus = new EventBus();
            GameSettings.Load();
            Text = new Localizer(lang => Resources.Load<TextAsset>("Localization/" + lang).text, PlayerPrefs.GetString(LanguageKey, "ru"));
            Sensitivity = Mathf.Clamp(PlayerPrefs.GetFloat(SensitivityKey, 1f), MinSensitivity, MaxSensitivity);
            CurlyWool = PlayerPrefs.GetInt(CurlyKey, 0) == 1 || Asked("-strigalCurly", "curly=1");
            ToolTest = ToolTestOverride ?? (Array.IndexOf(Environment.GetCommandLineArgs(), "-strigalTools") >= 0
                || (Application.platform == RuntimePlatform.WebGLPlayer && Application.absoluteURL.Contains("tools=1")));
            GoldTest = GoldTestOverride ?? (Array.IndexOf(Environment.GetCommandLineArgs(), "-strigalGold") >= 0
                || (Application.platform == RuntimePlatform.WebGLPlayer && Application.absoluteURL.Contains("gold=1")));
            CrewTest = CrewTestOverride ?? (Array.IndexOf(Environment.GetCommandLineArgs(), "-strigalCrew") >= 0
                || (Application.platform == RuntimePlatform.WebGLPlayer && Application.absoluteURL.Contains("crew=1")));
            if (Array.IndexOf(Environment.GetCommandLineArgs(), "-strigalAuto") >= 0 || (Application.platform == RuntimePlatform.WebGLPlayer && Application.absoluteURL.Contains("auto=1")))
            {
                CrewTest = true;
                CrewTestUpgrades = FullAuto();
            }
            PlansTest = PlansTestOverride ?? (Array.IndexOf(Environment.GetCommandLineArgs(), "-strigalPlans") >= 0
                || (Application.platform == RuntimePlatform.WebGLPlayer && Application.absoluteURL.Contains("plans=1")));
            LookTest = LookTestOverride ?? Asked("-strigalLook", "look=1");
            UiTest = Asked("-strigalUi", "ui=1");
            if (UiTest) { CrewTest = true; CrewTestUpgrades = FullAuto(); }
            StoryTest = StoryTestOverride ?? Asked("-strigalStory", "story=1");
            HerdTest = HerdTestOverride ?? HerdArgument();
            saves = new SaveService(SaveDirectoryOverride ?? Application.persistentDataPath);
            metaStore = new MetaStore(SaveDirectoryOverride ?? Application.persistentDataPath);
            Meta = Sandbox ? new MetaData() : LoadMeta();
            if (ToolTest) StartToolTest(); else if (HerdTest > 0) StartHerdTest(); else if (GoldTest) StartGoldTest(); else if (CrewTest) StartCrewTest(); else if (StoryTest) StartStoryTest(); else if (PlansTest || LookTest) { Data = new SaveData(); SetStatus("save.test"); } else Load();
            Farm = new Farm(Data, BalanceConfig.Parse(Resources.Load<TextAsset>("balance").text, ToolTest));
            if (HerdTest > 0) MixHerd();
            if (GoldTest) { Data.Sheep[1].Golden = Data.Sheep[3].Golden = true; Data.GoldenSeen = 2; }
            Bus.Subscribe<StationUsed>(e => { if (StationIds.All.Contains(e.StationId) && Data.StationsUsed.Add(e.StationId)) Save(); });
        }

        static bool Asked(string argument, string query) => Array.IndexOf(Environment.GetCommandLineArgs(), argument) >= 0
            || (Application.platform == RuntimePlatform.WebGLPlayer && Application.absoluteURL.Contains(query));

        /// <summary>Покупки, с которыми обычно приходят к плану с этим номером (с нуля): только для проверок и снимков.</summary>
        public static System.Collections.Generic.Dictionary<string, long> LookUpgrades(int stage)
        {
            var u = new System.Collections.Generic.Dictionary<string, long>();
            void Set(string id, params long[] byStage) { if (byStage[stage] > 0) u[id] = byStage[stage]; }
            Set(UpgradeIds.Pen, 0, 1, 2, 3, 4, 6);
            Set(UpgradeIds.Sheep, 0, 12, 30, 60, 100, 200);
            Set(UpgradeIds.Pasture, 0, 1, 2, 3, 4, 5);
            Set(UpgradeIds.TableLight, 0, 1, 1, 1, 1, 1);
            Set(UpgradeIds.Dog, 0, 1, 1, 1, 1, 1);
            Set(UpgradeIds.Apprentices, 0, 0, 2, 4, 6, 6);
            Set(UpgradeIds.Drovers, 0, 0, 1, 2, 3, 4);
            Set(UpgradeIds.Loaders, 0, 0, 1, 2, 3, 3);
            Set(UpgradeIds.AutoStations, 0, 0, 0, 0, 6, 16);
            Set(UpgradeIds.FeedConveyor, 0, 0, 0, 0, 1, 4);
            Set(UpgradeIds.WoolConveyor, 0, 0, 0, 0, 1, 3);
            return u;
        }

        /// <summary>Только в проверке вида: перейти к виду фермы, будто столько планов уже закрыто.</summary>
        public void ShowStage(int stage)
        {
            if (!LookTest) throw new InvalidOperationException("look test only");
            Data.PlansCompleted = stage;
            foreach (var x in LookUpgrades(stage)) Data.Upgrades[x.Key] = x.Key == UpgradeIds.Sheep ? x.Value - 1 : x.Value;
            // последняя овца покупается по-настоящему: вместе с ней приходит всё стадо
            Data.Coins += 1_000_000;
            if (Data.Upgrades.ContainsKey(UpgradeIds.Sheep)) Farm.TryBuy(UpgradeIds.Sheep);
        }

        void StartStoryTest()
        {
            Data = new SaveData { PlansCompleted = 6, MilestonesGiven = 7, CreditedGrams = 100_000_000_000, FactGrams = 5_000_000_000, Coins = 1000 };
            Data.Upgrades[UpgradeIds.Dog] = 1;
            SetStatus("save.story");
        }

        MetaData LoadMeta()
        {
            try { return metaStore.Load(); }
            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { Debug.LogWarning("gallery read failed: " + e.GetType().Name); return new MetaData(); }
        }

        /// <summary>
        /// Закончить прохождение. Сначала галерея, потом сейв: если игру закрыть между ними, финал уже открыт, а выбор можно подтвердить снова.
        /// </summary>
        /// <returns>false, если этот финал сейчас недоступен или прохождение уже закончено.</returns>
        public bool Finish(string ending)
        {
            if (!Farm.CanFinish(ending)) return false;
            Meta.Endings.Add(ending);
            Meta.LastDog = Farm.Shop.Level(UpgradeIds.Dog) > 0;
            if (!Sandbox)
                try { metaStore.Save(Meta); }
                catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { Debug.LogWarning("gallery write failed: " + e.GetType().Name); }
            Farm.Finish(ending);
            Save();
            return true;
        }

        /// <summary>Начать с чистой фермы. Прежний сейв остаётся на диске как *.previous, галерея и настройки не меняются.</summary>
        public void NewGame()
        {
            if (!Sandbox)
            {
                try { saves.Archive(); }
                catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { SetStatus("save.failed"); return; }
                FileSync.Flush(_ => { });
            }
            restarting = true;
            Restart();
        }

        /// <summary>Перечитать всё с диска: главное меню после финала и новая игра.</summary>
        public void Restart() => UnityEngine.SceneManagement.SceneManager.LoadScene(gameObject.scene.name);

        void StartToolTest()
        {
            Data = new SaveData { Coins = 100_000 };
            foreach (var id in ToolIds.All) Data.Tools.Add(id);
            SetStatus("save.test");
        }

        static int HerdArgument()
        {
            var args = Environment.GetCommandLineArgs();
            var i = Array.IndexOf(args, "-strigalHerd");
            var text = i >= 0 && i + 1 < args.Length ? args[i + 1] : "";
            if (Application.platform == RuntimePlatform.WebGLPlayer)
                text = System.Text.RegularExpressions.Regex.Match(Application.absoluteURL, "[?&]herd=(\\d+)").Groups[1].Value;
            return int.TryParse(text, out var n) ? Mathf.Clamp(n, 5, 250) : 0;
        }

        void StartHerdTest()
        {
            Data = new SaveData { PlansCompleted = 5 };
            if (HerdTest > 5) Data.Upgrades[UpgradeIds.Sheep] = HerdTest - 5;
            var size = PenLayout.IndexFor(HerdTest);
            if (size > 0) Data.Upgrades[UpgradeIds.Pen] = size;
            SetStatus("save.test");
        }

        public static System.Collections.Generic.Dictionary<string, long> FullCrew() => new System.Collections.Generic.Dictionary<string, long>
            { [UpgradeIds.Sheep] = 55, [UpgradeIds.Pen] = 3, [UpgradeIds.Apprentices] = 6, [UpgradeIds.Drovers] = 4, [UpgradeIds.Loaders] = 3 };

        void StartCrewTest()
        {
            Data = new SaveData { PlansCompleted = 5 };
            foreach (var x in CrewTestUpgrades) if (x.Value > 0) Data.Upgrades[x.Key] = x.Value;
            SetStatus("save.test");
        }

        void StartGoldTest()
        {
            Data = new SaveData { Coins = 1000, PlansCompleted = 2, GoldRandom = DateTime.Now.Ticks };
            foreach (var id in ToolIds.All.Take(3)) Data.Tools.Add(id);
            Data.SelectedTool = ToolIds.Electric;
            foreach (var id in new[] { UpgradeIds.Dog, UpgradeIds.DogTraining, UpgradeIds.DogDelivery }) Data.Upgrades[id] = 1;
            Data.Upgrades[UpgradeIds.Bag] = 3;
            SetStatus("save.test");
        }

        /// <summary>Половина стада растёт, каждая со своего места: так стадо выглядит в работе.</summary>
        void MixHerd()
        {
            for (var i = 0; i < Data.Sheep.Count; i += 2)
            {
                Array.Clear(Data.Sheep[i].Wool, 0, SheepRecord.WoolSegments);
                Data.Sheep[i].State = SheepState.Growing;
                Data.Sheep[i].RegrowMsLeft = Farm.RegrowMs * (i % 40 + 1) / 41;
            }
        }

        void Load()
        {
            try
            {
                var r = saves.Load();
                Data = r.Data ?? new SaveData { GoldRandom = DateTime.Now.Ticks };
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
            if (SaveProtected || Sandbox || restarting) return;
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
            if (Sandbox) return;
            try { saves.SetAside(); }
            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { SetStatus("save.failed"); return; }
            SaveProtected = false;
            Save();
        }

        void SetStatus(string key) { SaveStatusKey = key; Bus.Publish(new SaveStateChanged()); }

        /// <summary>Вид шерсти: обычный или «пушистее». Временный выбор до решения владельца, на правила не влияет.</summary>
        public bool CurlyWool { get; private set; }
        public void SetCurlyWool(bool on)
        {
            CurlyWool = on;
            PlayerPrefs.SetInt(CurlyKey, on ? 1 : 0);
        }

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
