using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using NUnit.Framework;
using Strigal.Core;
using Strigal.Economy;
using UnityEngine;

namespace Strigal.Tests.EditMode
{
    /// <summary>M15: искажённые числа, резервная копия, перенос всех схем и загрузка в любой момент игры.</summary>
    public class SaveIntegrityTests
    {
        const string Fixtures = "Assets/Tests/EditMode/Fixtures/save_v";
        static BalanceConfig Balance => BalanceConfig.Parse(Resources.Load<TextAsset>("balance").text);
        string dir;
        SaveService saves;

        [SetUp] public void SetUp() => saves = new SaveService(dir = Path.Combine(Path.GetTempPath(), "strigal-check-" + Guid.NewGuid().ToString("N")));
        [TearDown] public void TearDown() { if (Directory.Exists(dir)) Directory.Delete(dir, true); }

        [Test] public void EveryChangedDigitIsNoticed()
        {
            var text = SaveCodec.Encode(SaveCodec.Decode(File.ReadAllText(Fixtures + "9.json")));
            var tried = 0;
            for (var i = 0; i < text.Length; i++)
            {
                if (!char.IsDigit(text[i])) continue;
                var bad = text.Substring(0, i) + (text[i] == '9' ? '8' : (char)(text[i] + 1)) + text.Substring(i + 1);
                try { SaveCodec.Decode(bad); Assert.Fail("not noticed at " + i + ": " + bad.Substring(Math.Max(0, i - 30), 40)); }
                catch (FormatException) { tried++; }
                catch (NewerSchemaException) { tried++; }
            }
            Assert.Greater(tried, 100);
        }

        [Test] public void MissingOrForeignChecksumIsRejected()
        {
            var text = SaveCodec.Encode(new SaveData { Coins = 77 });
            var at = text.IndexOf("\"check\": \"", StringComparison.Ordinal) + 10;
            Assert.Greater(at, 10);
            Assert.Throws<FormatException>(() => SaveCodec.Decode(text.Remove(at, 16)));
            Assert.Throws<FormatException>(() => SaveCodec.Decode(text.Replace("\"check\"", "\"chack\"")));
            // перенос строк файла другой программой не портит сейв
            Assert.AreEqual(77, SaveCodec.Decode(text.Replace("\n", "\r\n")).Coins);
        }

        [Test] public void DistortedMain_LoadsBackupAndKeepsBothFiles()
        {
            saves.Save(new SaveData { Coins = 100 });
            saves.Save(new SaveData { Coins = 200 });
            var bad = File.ReadAllText(saves.MainPath).Replace("\"coins\": 200", "\"coins\": 900");
            File.WriteAllText(saves.MainPath, bad);
            var r = saves.Load();
            Assert.AreEqual((SaveState.Backup, 100L), (r.State, r.Data.Coins));
            Assert.IsFalse(saves.Save(r.Data), "nothing is overwritten without the player's decision");
            saves.SetAside();
            Assert.IsTrue(saves.Save(r.Data));
            Assert.AreEqual((SaveState.Ok, 100L), (saves.Load().State, saves.Load().Data.Coins));
            Assert.AreEqual(bad, File.ReadAllText(saves.MainPath + ".aside-1"));
        }

        [Test] public void EveryOldSchema_BecomesCurrentAndStaysEqual([NUnit.Framework.Range(1, 9)] int version)
        {
            var old = SaveCodec.Decode(File.ReadAllText(Fixtures + version + ".json"));
            var f = new Farm(old, Balance);
            var coins = old.Coins; var fact = old.FactGrams; var bag = old.BagGrams;
            Assert.IsTrue(saves.Save(f.State));
            var r = saves.Load();
            Assert.AreEqual(SaveState.Ok, r.State);
            Assert.AreEqual((coins, fact, bag), (r.Data.Coins, r.Data.FactGrams, r.Data.BagGrams));
            Assert.AreEqual(SaveCodec.Encode(f.State), SaveCodec.Encode(r.Data));
            StringAssert.Contains("\"schemaVersion\": " + SaveData.CurrentSchema, File.ReadAllText(saves.MainPath));
        }

        /// <summary>Вся шерсть, которая уже срезана: сданная, в мешке, в контейнерах и в руках.</summary>
        static long Wool(SaveData d) => d.FactGrams + d.BagGrams + d.Cargo.Values.Sum();

        [Test] public void ReloadAtAnyMoment_LosesNothing([Values(1, 2, 3)] int seed)
        {
            var random = new System.Random(seed);
            var d = new SaveData { PlansCompleted = 5, Coins = 5000, GoldRandom = seed };
            foreach (var id in ToolIds.All) d.Tools.Add(id);
            foreach (var (id, level) in new[] { (UpgradeIds.Sheep, 20L), (UpgradeIds.Pen, 2L), (UpgradeIds.Dog, 1L), (UpgradeIds.DogTraining, 1L), (UpgradeIds.DogDelivery, 1L), (UpgradeIds.Apprentices, 2L), (UpgradeIds.Drovers, 1L), (UpgradeIds.Loaders, 1L), (UpgradeIds.AutoStations, 2L), (UpgradeIds.FeedConveyor, 1L), (UpgradeIds.WoolConveyor, 1L) }) d.Upgrades[id] = level;
            var f = new Farm(d, Balance);
            var all = Enumerable.Range(0, SheepRecord.WoolSegments).ToArray();
            for (var step = 0; step < 1500; step++)
            {
                var s = f.State.Sheep[random.Next(f.State.Sheep.Count)];
                var led = f.State.Sheep.Where(x => x.State == SheepState.Reserved || x.State == SheepState.InTransit).OrderBy(x => x.Id).FirstOrDefault(x => random.Next(2) == 0) ?? s;
                foreach (var home in f.State.Sheep.Where(x => x.State == SheepState.Returning).ToArray()) if (random.Next(4) == 0) f.Arrive(home); // в игре приход засчитывает сцена
                switch (random.Next(11))
                {
                    case 0: f.TryTake(s); break;
                    case 1: f.TryLead(led); break;
                    case 2: f.TryPlace(f.Led != null && f.Led.Golden ? StationIds.GoldTable : StationIds.Table); break;
                    case 3: f.Cut(all, f.ShearUnitsPerSecond * random.Next(1, 20), random.Next(2) == 0 ? StationIds.Table : StationIds.GoldTable); break;
                    case 4: f.Deliver(); break;
                    case 5: f.Tick(random.Next(1, 20_000)); break;
                    case 6: f.StationShear(random.Next(2), random.Next(1, 9000)); break;
                    case 7: { var w = CrewIds.Drover(0); f.TryTake(s, w); f.TryPlace(CrewIds.Station(random.Next(2)), w); break; }
                    case 8: f.TakeWool(random.Next(2), CrewIds.Loader(0)); break;
                    case 9: f.DeliverWool(CrewIds.Loader(0)); break;
                    default: if (random.Next(4) == 0) f.TryRelease(led); break;
                }
                if (step % 5 != 0) continue;
                var before = f.State;
                var text = SaveCodec.Encode(before);
                var after = SaveCodec.Decode(text);
                Assert.AreEqual(text, SaveCodec.Encode(after), "step " + step);
                f = new Farm(after, Balance);
                Assert.AreEqual((before.Coins, before.CoinRemainderMilli, before.CreditedGrams, before.PlansCompleted, Wool(before), before.Sheep.Count, before.Sheep.Count(x => x.Golden)),
                    (after.Coins, after.CoinRemainderMilli, after.CreditedGrams, after.PlansCompleted, Wool(after), after.Sheep.Count, after.Sheep.Count(x => x.Golden)), "step " + step);
                foreach (var x in before.Sheep) CollectionAssert.AreEqual(x.Wool, after.Sheep.Single(y => y.Id == x.Id).Wool);
            }
            Assert.Greater(f.State.FactGrams, 0, "the walk really played");
        }

        [Test] public void AbsurdLevelsInOldSaves_DoNotBreakTheFarm()
        {
            var d = new SaveData { PlansCompleted = 6, SpeedLevel = long.MaxValue, WidthLevel = long.MaxValue };
            foreach (var id in UpgradeIds.All) if (id != UpgradeIds.ShearSpeed && id != UpgradeIds.ShearWidth) d.Upgrades[id] = long.MaxValue;
            var f = new Farm(d, Balance);
            Assert.AreEqual(250, f.State.Sheep.Count);
            f.Tick(1000);
            f.ObserveCrew(1000);
            foreach (var n in f.Balance.Catalog.Nodes) Assert.AreNotEqual(ShopBlock.None, f.Shop.Check(n.Id), n.Id);
        }
    }
}
