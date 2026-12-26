using System;
using System.IO;
using System.Linq;
using NUnit.Framework;
using Strigal.Core;
using Strigal.Economy;

namespace Strigal.Tests.EditMode
{
    public class LedgerTests
    {
        const long Above2To53 = 9007199254740993; // 2^53 + 1, в double не представимо

        [Test] public void Deliver_KeepsExactValuesAbove2To53()
        {
            var s = new SaveData { Coins = Above2To53, FactGrams = Above2To53, CreditedGrams = Above2To53 };
            new Ledger(s).Deliver(1000, 1, 1);
            Assert.AreEqual(Above2To53 + 1, s.Coins);
            Assert.AreEqual(Above2To53 + 1000, s.FactGrams);
            Assert.AreEqual(Above2To53 + 1000, s.CreditedGrams);
        }

        [Test] public void Deliver_ReachesCampaignGoal()
        {
            var s = new SaveData();
            new Ledger(s).Deliver(200_000_000, 50, 500); // 200 т × 500 = 100 000 т
            Assert.AreEqual(100_000_000_000, s.CreditedGrams);
            Assert.AreEqual(200_000_000, s.FactGrams);
            Assert.AreEqual(10_000_000, s.Coins);
        }

        [Test] public void Deliver_SplittingBatchDoesNotChangeIncome()
        {
            var whole = new SaveData();
            new Ledger(whole).Deliver(9999, 7, 5);
            var split = new SaveData();
            var ledger = new Ledger(split);
            for (var i = 0; i < 9999; i++) ledger.Deliver(1, 7, 5);
            Assert.AreEqual(whole.Coins, split.Coins);
            Assert.AreEqual(whole.CoinRemainderMilli, split.CoinRemainderMilli);
            Assert.AreEqual(whole.CreditedGrams, split.CreditedGrams);
        }

        [TestCase(long.MaxValue, 2, 1, 0, TestName = "Overflow_PriceProduct")]
        [TestCase(long.MaxValue / 2, 1, 3, 0, TestName = "Overflow_CreditProduct")]
        [TestCase(1000, 1, 1, long.MaxValue, TestName = "Overflow_Sum")]
        public void Deliver_OverflowThrowsAndChangesNothing(long grams, long price, long k, long start)
        {
            var s = new SaveData { Coins = start, FactGrams = start, CreditedGrams = start, CoinRemainderMilli = 1 };
            Assert.Throws<OverflowException>(() => new Ledger(s).Deliver(grams, price, k));
            Assert.AreEqual((start, start, start, 1L), (s.Coins, s.FactGrams, s.CreditedGrams, s.CoinRemainderMilli));
        }

        [Test] public void Spend_NeverGoesNegative()
        {
            var s = new SaveData { Coins = 10 };
            Assert.IsFalse(new Ledger(s).TrySpend(11));
            Assert.IsTrue(new Ledger(s).TrySpend(10));
            Assert.AreEqual(0, s.Coins);
        }
    }

    public class SaveTests
    {
        const string Fixture = "Assets/Tests/EditMode/Fixtures/save_v1.json";
        string dir;
        SaveService saves;

        [SetUp] public void SetUp()
        {
            dir = Path.Combine(Path.GetTempPath(), "strigal-test-" + Guid.NewGuid().ToString("N"));
            saves = new SaveService(dir);
        }
        [TearDown] public void TearDown() { if (Directory.Exists(dir)) Directory.Delete(dir, true); }

        void WriteMain(string text) { Directory.CreateDirectory(dir); File.WriteAllText(saves.MainPath, text); }
        static SaveData Coins(long n) => new SaveData { Coins = n };
        static string NewerJson() => File.ReadAllText(Fixture).Replace("\"schemaVersion\": 1", "\"schemaVersion\": " + (SaveData.CurrentSchema + 1));
        /// <summary>Запись в текущей схеме без полей, которых не было в схеме version: сравнение со старым файлом до знака.</summary>
        static string As(int version, SaveData d)
        {
            var text = SaveCodec.Encode(d).Replace("\"schemaVersion\": " + SaveData.CurrentSchema, "\"schemaVersion\": " + version);
            text = System.Text.RegularExpressions.Regex.Replace(text, ",\n  \"check\": \"[0-9a-f]{16}\"", "");
            if (version < 9) text = text.Replace("  \"lettersRead\": [],\n  \"room\": [],\n  \"ending\": \"\",\n", "");
            if (version < 8) text = text.Replace("  \"milestonesGiven\": 0,\n", "");
            if (version < 6) text = text.Replace("  \"cargo\": {},\n", "");
            if (version < 5) text = System.Text.RegularExpressions.Regex.Replace(text, "\n +\"(goldRandom|goldenSeen|dogName|golden)\": [^\n]*", "");
            if (version < 4) text = text.Replace("  \"plansCompleted\": 0,\n  \"upgrades\": {},\n", "");
            return text;
        }

        [Test] public void RoundTrip_LargeNumbersAreExact()
        {
            var d = new SaveData { Coins = long.MaxValue, CoinRemainderMilli = 999, FactGrams = 9007199254740993, CreditedGrams = 100_000_000_000 };
            d.StationsUsed.Add(StationIds.Pen);
            Assert.IsTrue(saves.Save(d));
            var r = saves.Load();
            Assert.AreEqual(SaveState.Ok, r.State);
            Assert.AreEqual(long.MaxValue, r.Data.Coins);
            Assert.AreEqual(999, r.Data.CoinRemainderMilli);
            Assert.AreEqual(9007199254740993, r.Data.FactGrams);
            Assert.AreEqual(100_000_000_000, r.Data.CreditedGrams);
            CollectionAssert.AreEqual(new[] { StationIds.Pen }, r.Data.StationsUsed);
        }

        [Test] public void FixtureV1_MigratesWithoutLoss()
        {
            var d = SaveCodec.Decode(File.ReadAllText(Fixture));
            Assert.AreEqual(9007199254740993, d.Coins);
            Assert.AreEqual(long.MaxValue, d.CreditedGrams);
            Assert.IsTrue(d.StationsUsed.Contains("unknown_future_station"));
            Assert.AreEqual(100_000_000_000, d.FactGrams);
            Assert.AreEqual(250, d.CoinRemainderMilli);
            Assert.AreEqual(0, d.BagGrams);
            Assert.IsEmpty(d.Sheep);
            var again = SaveCodec.Decode(SaveCodec.Encode(d));
            Assert.AreEqual((d.Coins, d.FactGrams, d.CreditedGrams, d.CoinRemainderMilli), (again.Coins, again.FactGrams, again.CreditedGrams, again.CoinRemainderMilli));
            CollectionAssert.AreEqual(d.StationsUsed, again.StationsUsed);
        }

        [Test] public void FixtureV2_MigratesPurchaseToSpeedLevel()
        {
            var text = File.ReadAllText("Assets/Tests/EditMode/Fixtures/save_v2.json").Replace("\r\n", "\n");
            var d = SaveCodec.Decode(text);
            Assert.AreEqual(3210, d.BagGrams);
            Assert.AreEqual(5, d.Sheep.Count);
            Assert.AreEqual(1210, d.Sheep[1].GramsTaken);
            Assert.AreEqual(650, d.Sheep[1].Wool[42]);
            Assert.AreEqual((1L, 0L, ToolIds.Shears), (d.SpeedLevel, d.WidthLevel, d.SelectedTool));
            CollectionAssert.AreEqual(new[] { ToolIds.Shears }, d.Tools);
            Assert.AreEqual(SaveCodec.Encode(d), SaveCodec.Encode(SaveCodec.Decode(SaveCodec.Encode(d))));
        }

        [Test] public void FixtureV3_KeepsPurchasesAndGetsPlanFields()
        {
            var text = File.ReadAllText("Assets/Tests/EditMode/Fixtures/save_v3.json").Replace("\r\n", "\n");
            var d = SaveCodec.Decode(text);
            Assert.AreEqual((2L, 1L, ToolIds.Electric), (d.SpeedLevel, d.WidthLevel, d.SelectedTool));
            Assert.AreEqual(3, d.Tools.Count);
            Assert.AreEqual((0L, 0), (d.PlansCompleted, d.Upgrades.Count));
            // кроме новой схемы и новых полей ничего не изменилось
            Assert.AreEqual(text, As(3, d));
        }

        [Test] public void FixtureV4_MigratesWithoutGold()
        {
            var text = File.ReadAllText("Assets/Tests/EditMode/Fixtures/save_v4.json").Replace("\r\n", "\n");
            var d = SaveCodec.Decode(text);
            Assert.AreEqual((1L, 2L, 1L), (d.PlansCompleted, d.Upgrades[UpgradeIds.Bag], d.Upgrades[UpgradeIds.Pasture]));
            Assert.AreEqual(text, As(4, d));
            Assert.IsTrue(d.Sheep.All(s => !s.Golden) && d.GoldenSeen == 0 && d.DogName == "" && d.GoldRandom != 0);
            foreach (var (from, to) in new[] { ("\"bag\": 2", "\"bag\": 0"), ("\"bag\": 2", "\"laser\": 2"), ("\"plansCompleted\": 1", "\"plansCompleted\": -1"), ("\"bag\": 2", "\"shear_speed\": 2") })
                Assert.Throws<FormatException>(() => SaveCodec.Decode(text.Replace(from, to)), to);
        }

        [Test] public void FixtureV5_MigratesWithoutCrew()
        {
            var text = File.ReadAllText("Assets/Tests/EditMode/Fixtures/save_v5.json").Replace("\r\n", "\n");
            var d = SaveCodec.Decode(text);
            Assert.AreEqual((3L, "Бобик"), (d.GoldenSeen, d.DogName));
            Assert.AreEqual((true, 12000L, StationIds.GoldTable), (d.Sheep[4].Golden, d.Sheep[4].GramsTaken, d.Sheep[4].Owner));
            Assert.AreEqual(text, As(5, d));
            foreach (var (from, to) in new[] { ("\"goldenSeen\": 3", "\"goldenSeen\": -1"), ("\"dogName\": \"Бобик\"", "\"dogName\": \"Бобик Бобик Бобик\""), ("\"golden\": true", "\"golden\": 1"), ("\"owner\": \"table_gold\"", "\"owner\": \"table_manual_1\"") })
            {
                StringAssert.Contains(from, text);
                Assert.Throws<FormatException>(() => SaveCodec.Decode(text.Replace(from, to)), to);
            }
        }

        [Test] public void FixtureV6_LoadsAndOnlyTheSchemaNumberChanges()
        {
            var text = File.ReadAllText("Assets/Tests/EditMode/Fixtures/save_v6.json").Replace("\r\n", "\n");
            var d = SaveCodec.Decode(text);
            Assert.AreEqual((4500L, 6000L, 2000L), (d.Cargo["helper_1"], d.Cargo["loader_1"], d.Cargo["apprentice_2"]));
            Assert.AreEqual("helper_1", d.Sheep[3].Owner);
            Assert.AreEqual(text, As(6, d));
            foreach (var (from, to) in new[] { ("\"helper_1\": 4500", "\"helper_1\": 0"), ("\"helper_1\": 4500", "\"drover_1\": 4500"), ("\"helper_1\": 4500", "\"helper_10\": 4500"), ("\"owner\": \"table_gold\"", "\"owner\": \"helper_2\"") })
            {
                StringAssert.Contains(from, text);
                Assert.Throws<FormatException>(() => SaveCodec.Decode(text.Replace(from, to)), to);
            }
        }

        [Test] public void FixtureV7_LoadsAndNothingIsLost()
        {
            var text = File.ReadAllText("Assets/Tests/EditMode/Fixtures/save_v7.json").Replace("\r\n", "\n");
            var d = SaveCodec.Decode(text);
            Assert.AreEqual((5000L, 800L), (d.Cargo["auto_3"], d.Cargo[CrewIds.WoolBelt]));
            Assert.AreEqual(("belt_2", "auto_3"), (d.Sheep[0].Owner, d.Sheep[3].Owner));
            Assert.AreEqual(text, As(7, d));
            foreach (var (from, to) in new[] { ("\"auto_3\": 5000", "\"auto_17\": 5000"), ("\"wool_belt\": 800", "\"belt_1\": 800"), ("\"wool_belt\": 800", "\"wool_belt\": 0"), ("\"owner\": \"table_gold\"", "\"owner\": \"auto_1\""), ("\"owner\": \"table_gold\"", "\"owner\": \"belt_1\""), ("\"owner\": \"belt_2\"", "\"owner\": \"auto_3\"") })
            {
                StringAssert.Contains(from, text);
                Assert.Throws<FormatException>(() => SaveCodec.Decode(text.Replace(from, to)), to);
            }
            // овца с ленты после загрузки возвращается в загон, шерсть и овцы на станциях остаются
            var f = new Farm(d, BalanceConfig.Parse(File.ReadAllText("Assets/Strigal/Data/Resources/balance.json")));
            Assert.AreEqual((SheepState.ReadyNormal, ""), (d.Sheep[0].State, d.Sheep[0].Owner));
            Assert.AreEqual(d.Sheep[3], f.On("auto_3"));
        }

        [Test] public void FixtureV8_LoadsAndReencodesIdentically()
        {
            var text = File.ReadAllText("Assets/Tests/EditMode/Fixtures/save_v8.json").Replace("\r\n", "\n");
            var d = SaveCodec.Decode(text);
            Assert.AreEqual((1L, 1L), (d.PlansCompleted, d.MilestonesGiven));
            Assert.AreEqual(text, As(8, d));
            foreach (var bad in new[] { "-1", "3", "\"1\"" })
                Assert.Throws<FormatException>(() => SaveCodec.Decode(text.Replace("\"milestonesGiven\": 1", "\"milestonesGiven\": " + bad)), bad);
        }

        [Test] public void FixtureV9_LoadsAndReencodesIdentically()
        {
            var text = File.ReadAllText("Assets/Tests/EditMode/Fixtures/save_v9.json").Replace("\r\n", "\n");
            var d = SaveCodec.Decode(text);
            Assert.IsTrue(d.LettersRead.Contains("start") && d.Room.Contains(RoomSteps.Report));
            Assert.AreEqual(EndingIds.Positive, d.Ending);
            Assert.AreEqual(text, As(9, d));
        }

        [TestCase("\"selectedTool\": \"clipper_electric\"", "\"selectedTool\": \"clipper_pro\"", TestName = "CorruptV3_SelectedNotOwned")]
        [TestCase("\"clipper_mechanical\"", "\"laser\"", TestName = "CorruptV3_UnknownTool")]
        [TestCase("\"widthLevel\": 1", "\"widthLevel\": -1", TestName = "CorruptV3_Level")]
        public void CorruptV3_IsRejected(string from, string to)
        {
            var text = File.ReadAllText("Assets/Tests/EditMode/Fixtures/save_v3.json");
            StringAssert.Contains(from, text);
            Assert.Throws<FormatException>(() => SaveCodec.Decode(text.Replace(from, to)));
        }

        [TestCase("\"state\": \"OnStation\"", "\"state\": \"Flying\"", TestName = "CorruptV2_State")]
        [TestCase("\"id\": \"sheep_002\"", "\"id\": \"sheep_001\"", TestName = "CorruptV2_DuplicateSheep")]
        [TestCase("\"owner\": \"table_manual_1\"", "\"owner\": \"\"", TestName = "CorruptV2_NoOwner")]
        [TestCase("\"bagGrams\": 3210", "\"bagGrams\": -1", TestName = "CorruptV2_Bag")]
        public void CorruptV2_IsRejected(string from, string to)
        {
            var text = File.ReadAllText("Assets/Tests/EditMode/Fixtures/save_v2.json");
            StringAssert.Contains(from, text);
            Assert.Throws<FormatException>(() => SaveCodec.Decode(text.Replace(from, to)));
        }

        [Test] public void MissingSave_IsReported() => Assert.AreEqual(SaveState.Missing, saves.Load().State);

        [Test] public void SecondSave_KeepsPreviousAsBackup()
        {
            saves.Save(Coins(1)); saves.Save(Coins(2));
            Assert.AreEqual(2, saves.Load().Data.Coins);
            Assert.AreEqual(1, SaveCodec.Decode(File.ReadAllText(saves.BackupPath)).Coins);
            Assert.IsFalse(File.Exists(saves.MainPath + ".tmp"));
        }

        [Test] public void InterruptedWrite_LeavesPreviousSaveUsable()
        {
            saves.Save(Coins(1));
            File.WriteAllText(saves.MainPath + ".tmp", "{ \"schemaVer");
            Assert.AreEqual(1, saves.Load().Data.Coins);
            Assert.IsTrue(saves.Save(Coins(2)));
            Assert.AreEqual(2, saves.Load().Data.Coins);
        }

        [Test] public void MissingMain_LoadsBackup()
        {
            saves.Save(Coins(1)); saves.Save(Coins(2));
            File.Delete(saves.MainPath);
            var r = saves.Load();
            Assert.AreEqual((SaveState.Backup, 1L), (r.State, r.Data.Coins));
        }

        [Test] public void CorruptMain_LoadsBackup_AndIsNotOverwrittenSilently()
        {
            saves.Save(Coins(1)); saves.Save(Coins(2));
            WriteMain("{ broken");
            var r = saves.Load();
            Assert.AreEqual((SaveState.Backup, 1L), (r.State, r.Data.Coins));
            Assert.IsFalse(saves.Save(Coins(3)));
            Assert.AreEqual("{ broken", File.ReadAllText(saves.MainPath));

            saves.SetAside();
            Assert.IsTrue(saves.Save(Coins(3)));
            Assert.AreEqual(3, saves.Load().Data.Coins);
            Assert.AreEqual("{ broken", File.ReadAllText(saves.MainPath + ".aside-1"));
            Assert.AreEqual(1, SaveCodec.Decode(File.ReadAllText(saves.BackupPath)).Coins);
        }

        [Test] public void NewerSave_IsNotLoadedOrOverwritten()
        {
            WriteMain(NewerJson());
            var r = saves.Load();
            Assert.AreEqual(SaveState.Newer, r.State);
            Assert.IsNull(r.Data);
            Assert.IsFalse(saves.Save(Coins(1)));
            Assert.AreEqual(NewerJson(), File.ReadAllText(saves.MainPath));
        }

        [Test] public void NewerBackup_IsProtectedToo()
        {
            saves.Save(Coins(1));
            File.WriteAllText(saves.BackupPath, NewerJson());
            Assert.IsFalse(saves.Save(Coins(2)));
            Assert.AreEqual(NewerJson(), File.ReadAllText(saves.BackupPath));
        }

        [TestCase("", TestName = "Corrupt_Empty")]
        [TestCase("[]", TestName = "Corrupt_NotObject")]
        [TestCase("{}", TestName = "Corrupt_NoFields")]
        [TestCase("FIXTURE:9007199254740993>1.5", TestName = "Corrupt_Fraction")]
        [TestCase("FIXTURE:9007199254740993>1e3", TestName = "Corrupt_Exponent")]
        [TestCase("FIXTURE:9007199254740993>-1", TestName = "Corrupt_Negative")]
        [TestCase("FIXTURE:9223372036854775807>9223372036854775808", TestName = "Corrupt_OutOfLongRange")]
        [TestCase("FIXTURE:9007199254740993>\"5\"", TestName = "Corrupt_WrongType")]
        public void CorruptSave_IsRejected(string text)
        {
            if (text.StartsWith("FIXTURE:"))
            {
                var edit = text.Substring(8).Split('>');
                text = File.ReadAllText(Fixture).Replace(edit[0], edit[1]);
            }
            WriteMain(text);
            Assert.AreEqual(SaveState.Corrupt, saves.Load().State);
            Assert.IsFalse(saves.Save(Coins(1)));
            Assert.AreEqual(text, File.ReadAllText(saves.MainPath));
        }
    }

    public class LocalizationTests
    {
        const string Dir = "Assets/Strigal/Localization/Resources/Localization/";

        [Test] public void AllLanguagesHaveSameNonEmptyKeysAndPlaceholders()
        {
            var ru = Localizer.ParseTable(File.ReadAllText(Dir + "ru.json"));
            foreach (var lang in Localizer.Languages)
            {
                var t = Localizer.ParseTable(File.ReadAllText(Dir + lang + ".json"));
                CollectionAssert.AreEquivalent(ru.Keys, t.Keys, lang);
                foreach (var kv in t)
                {
                    Assert.IsNotEmpty(kv.Value, lang + ":" + kv.Key);
                    for (var i = 0; i < 6; i++) Assert.AreEqual(ru[kv.Key].Contains("{" + i + "}"), kv.Value.Contains("{" + i + "}"), lang + ":" + kv.Key);
                }
            }
        }

        [Test] public void KeysUsedInCodeExist()
        {
            var ru = Localizer.ParseTable(File.ReadAllText(Dir + "ru.json"));
            foreach (var id in StationIds.All) Assert.Contains("station." + id + ".name", ru.Keys);
            foreach (var s in Enum.GetNames(typeof(SaveState))) Assert.Contains("save." + s, ru.Keys);
            var used = Directory.GetFiles("Assets/Strigal", "*.cs", SearchOption.AllDirectories)
                .SelectMany(f => System.Text.RegularExpressions.Regex.Matches(File.ReadAllText(f), "\"((?:menu|save|station|debug|prompt)\\.[A-Za-z0-9_.]*[A-Za-z0-9_])\"").Cast<System.Text.RegularExpressions.Match>())
                .Select(m => m.Groups[1].Value).Distinct().ToList();
            Assert.IsNotEmpty(used);
            foreach (var key in used) Assert.Contains(key, ru.Keys);
        }
    }
}
