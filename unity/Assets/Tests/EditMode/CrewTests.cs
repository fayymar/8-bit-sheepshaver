using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using NUnit.Framework;
using Strigal.Core;
using Strigal.Economy;

namespace Strigal.Tests.EditMode
{
    /// <summary>M8: погонщики, подмастерья, грузчики, контейнеры и учёт узких мест.</summary>
    public class CrewTests
    {
        static BalanceConfig Balance() => BalanceConfig.Parse(File.ReadAllText("Assets/Strigal/Data/Resources/balance.json"));

        static Farm Open(int apprentices = 1, int drovers = 0, int loaders = 0, int sheep = 0, params (string id, int level)[] more)
        {
            var d = new SaveData { PlansCompleted = 5 };
            foreach (var (id, level) in new[] { (UpgradeIds.Apprentices, apprentices), (UpgradeIds.Drovers, drovers), (UpgradeIds.Loaders, loaders), (UpgradeIds.Sheep, sheep), (UpgradeIds.Pen, 6) }.Concat(more))
                if (level > 0) d.Upgrades[id] = level;
            return new Farm(d, Balance());
        }

        static SheepRecord Put(Farm f, int station, string worker)
        {
            var s = f.State.Sheep.First(x => x.State == SheepState.ReadyNormal && !x.Golden);
            Assert.IsTrue(f.TryTake(s, worker) && f.TryLead(s) && f.TryPlace(CrewIds.Station(station), worker));
            return s;
        }
        static long Total(Farm f) => f.State.FactGrams + f.State.BagGrams + f.State.Cargo.Values.Sum();

        [Test] public void Apprentice_ShearsOneSheepIntoTheContainer()
        {
            var f = Open();
            var s = Put(f, 0, CrewIds.Apprentice(0));
            long grams = 0, ms = 0;
            for (var done = false; !done; ms += 100) { var r = f.StationShear(0, 100); grams += r.Grams; done = r.Finished; Assert.Less(ms, 30_000); }
            Assert.AreEqual((2000L, 2000L, SheepState.Returning), (grams, f.Cargo(CrewIds.Station(0)), s.State));
            Assert.That(ms, Is.InRange(23_000, 24_000), "96% of the fleece in 24 s");
            Assert.AreEqual((0L, 0L), (f.State.FactGrams, f.State.Coins), "wool is not income until the intake");
        }

        [Test] public void Shearing_DoesNotDependOnFrameRate([Values(1, 4, 16, 33, 66, 250)] int step)
        {
            var f = Open(1, 0, 0, 0, (UpgradeIds.ApprenticeSpeed, 1));
            Put(f, 0, CrewIds.Apprentice(0));
            for (var ms = 0; ms < 8000; ms += step) f.StationShear(0, Math.Min(step, 8000 - ms));
            Assert.AreEqual(8000 * 1.25 / 24_000 * 2000, f.Cargo(CrewIds.Station(0)), 1);
        }

        [Test] public void FullContainer_StopsWithoutLosingWool()
        {
            var f = Open();
            f.State.Cargo[CrewIds.Station(0)] = 9000;
            Assert.IsFalse(f.HasRoom(0));
            var s = Put(f, 0, CrewIds.Apprentice(0));
            for (var i = 0; i < 400; i++) f.StationShear(0, 100);
            Assert.AreEqual((10_000L, SheepState.OnStation, 1000L), (f.Cargo(CrewIds.Station(0)), s.State, s.GramsTaken));
            Assert.AreEqual(10_000, f.TakeWool(0, CrewIds.Apprentice(0)));
            for (var i = 0; i < 400 && s.State == SheepState.OnStation; i++) f.StationShear(0, 100);
            Assert.AreEqual((1000L, SheepState.Returning), (f.Cargo(CrewIds.Station(0)), s.State));
            Assert.AreEqual(11_000, Total(f));
        }

        [Test] public void Delivery_PaysOnce()
        {
            var f = Open(1, 0, 1);
            f.State.Cargo[CrewIds.Station(0)] = 6000;
            var loader = CrewIds.Loader(0);
            Assert.AreEqual(6000, f.TakeWool(0, loader));
            Assert.AreEqual(0, f.TakeWool(0, loader), "hands are full");
            Assert.AreEqual((6000L, 60L), (f.DeliverWool(loader).Grams, f.State.Coins));
            Assert.AreEqual(0, f.DeliverWool(loader).Grams);
            Assert.AreEqual((6000L, 60L), (f.State.FactGrams, f.State.Coins));
            Assert.AreEqual(0, f.State.Cargo.Count);
        }

        [Test] public void LoaderTakesNoMoreThanHisLimit()
        {
            var f = Open(1, 0, 1, 0, (UpgradeIds.Containers, 3));
            f.State.Cargo[CrewIds.Station(0)] = 90_000;
            Assert.AreEqual(20_000, f.TakeWool(0, CrewIds.Loader(0)));
            f.State.Upgrades[UpgradeIds.LoaderCapacity] = 2;
            Assert.AreEqual(70_000, f.TakeWool(0, CrewIds.Loader(1)));
        }

        [Test] public void Crew_NeverTouchesGoldOrTheManualTables()
        {
            var f = Open(2, 1);
            f.State.Tools.Add(ToolIds.Mechanical);
            f.State.Tools.Add(ToolIds.Electric);
            foreach (var x in f.State.Sheep) x.Golden = true;
            Assert.IsFalse(f.AnyReady());
            Assert.IsTrue(f.State.Sheep.All(x => !f.TryTake(x, CrewIds.Drover(0))));
            var s = f.State.Sheep[0];
            s.Golden = false;
            Assert.IsTrue(f.TryTake(s, CrewIds.Drover(0)) && f.TryLead(s));
            Assert.IsFalse(f.TryPlace(StationIds.Table, CrewIds.Drover(0)));
            Assert.IsFalse(f.TryPlace(StationIds.GoldTable, CrewIds.Drover(0)));
            Assert.IsTrue(f.TryPlace(CrewIds.Station(1), CrewIds.Drover(0)));
            var mine = f.State.Sheep[1];
            mine.Golden = false;
            Assert.IsTrue(f.TryTake(mine) && f.TryLead(mine));
            Assert.IsFalse(f.TryPlace(CrewIds.Station(0)), "the player does not use crew stations");
        }

        [Test] public void Reload_KeepsWoolAndTheSheepOnStations()
        {
            var f = Open(2, 1, 1);
            Put(f, 0, CrewIds.Drover(0));
            for (var i = 0; i < 100; i++) f.StationShear(0, 100);
            f.State.Cargo[CrewIds.Loader(0)] = 4000;
            var road = f.State.Sheep.First(x => x.State == SheepState.ReadyNormal);
            f.TryTake(road, CrewIds.Drover(0));
            var total = Total(f);
            var g = new Farm(SaveCodec.Decode(SaveCodec.Encode(f.State)), Balance());
            Assert.AreEqual(total, Total(g));
            Assert.AreEqual(f.On(CrewIds.Station(0)).Id, g.On(CrewIds.Station(0)).Id);
            Assert.AreEqual(SheepState.ReadyNormal, g.State.Sheep.First(x => x.Id == road.Id).State, "nobody keeps a sheep on the road");
            Assert.AreEqual(4000, g.DeliverWool(CrewIds.Loader(0)).Grams);
        }

        // ---- длинный прогон с простым расписанием вместо сцены: дорога занимает фиксированное время

        sealed class Run
        {
            public readonly Farm F;
            public long Shorn, Started;
            readonly Dictionary<string, (long left, Func<bool> done)> jobs = new Dictionary<string, (long, Func<bool>)>();
            public Run(Farm f) { F = f; Started = Total(f); }
            bool Busy(string w) => jobs.ContainsKey(w);
            bool Awaited(int st) => F.State.Sheep.Any(s => aim.TryGetValue(s.Owner, out var x) && x == st);
            readonly Dictionary<string, int> aim = new Dictionary<string, int>();

            void Bring(string w, int st, long ms)
            {
                var s = F.State.Sheep.FirstOrDefault(x => x.State == SheepState.ReadyNormal && !x.Golden);
                if (s == null) return;
                Assert.IsTrue(F.TryTake(s, w) && F.TryLead(s));
                aim[w] = st;
                // станция ещё занята — ждёт рядом
                jobs[w] = (ms, () => F.TryPlace(CrewIds.Station(st), w) && aim.Remove(w));
            }
            void Carry(string w, int st, long ms) { if (F.TakeWool(st, w) > 0) jobs[w] = (ms, () => F.DeliverWool(w).Grams > 0); }

            public void Step(long ms)
            {
                foreach (var w in jobs.Keys.ToArray())
                {
                    var (left, done) = jobs[w];
                    if (left > ms) { jobs[w] = (left - ms, done); continue; }
                    if (done()) jobs.Remove(w); else jobs[w] = (0, done);
                }
                for (var i = 0; i < F.Apprentices; i++)
                {
                    var me = CrewIds.Apprentice(i);
                    if (F.On(CrewIds.Station(i)) != null) { if (F.StationShear(i, ms).Finished) Shorn++; continue; }
                    if (Busy(me)) continue;
                    if (F.Loaders == 0 && !F.HasRoom(i)) Carry(me, i, 16_000);
                    else if (F.Drovers == 0 && F.HasRoom(i)) Bring(me, i, 16_000);
                }
                for (var i = 0; i < F.Drovers; i++)
                    if (!Busy(CrewIds.Drover(i)))
                        for (var st = 0; st < F.Apprentices; st++)
                            if (!Awaited(st) && F.HasRoom(st)) { Bring(CrewIds.Drover(i), st, 13_000); break; }
                for (var i = 0; i < F.Loaders; i++)
                    if (!Busy(CrewIds.Loader(i)))
                    {
                        var st = Enumerable.Range(0, F.Apprentices).OrderByDescending(x => F.Cargo(CrewIds.Station(x))).First();
                        if (F.Cargo(CrewIds.Station(st)) >= 4000) Carry(CrewIds.Loader(i), st, 20_000);
                    }
                foreach (var s in F.State.Sheep) F.Arrive(s);
                F.Tick(ms);
                F.ObserveCrew(ms);
            }
            public Run For(int minutes) { for (var i = 0; i < minutes * 600; i++) Step(100); return this; }
        }

        [Test] public void TwoHours_ConserveMassAndSheep()
        {
            var r = new Run(Open(6, 4, 3, 35, (UpgradeIds.ApprenticeSpeed, 3), (UpgradeIds.Containers, 1)));
            for (var i = 0; i < 24; i++)
            {
                r.For(5);
                var taken = r.F.State.Sheep.Sum(s => s.State == SheepState.OnStation ? s.GramsTaken : 0);
                Assert.AreEqual(r.Shorn * 2000 + taken, Total(r.F) - r.Started);
                Assert.AreEqual(40, r.F.State.Sheep.Select(s => s.Id).Distinct().Count());
                Assert.IsFalse(r.F.State.Sheep.Where(s => s.Owner != "").GroupBy(s => s.Owner).Any(g => g.Count() > 1));
                Assert.AreEqual(r.F.State.FactGrams / 100, r.F.State.Coins, "coins follow only the delivered mass");
                SaveCodec.Decode(SaveCodec.Encode(r.F.State));
            }
            Assert.Greater(r.Shorn, 1000);
        }

        [Test] public void MoreHandsGiveMore_UntilTheNextLimit()
        {
            long Hour(Farm f) => new Run(f).For(60).F.State.FactGrams;
            var alone = Hour(Open(1));
            var three = Hour(Open(3, 0, 0, 10));
            var helped = Hour(Open(3, 2, 1, 10));
            var faster = Hour(Open(3, 2, 1, 10, (UpgradeIds.ApprenticeSpeed, 3), (UpgradeIds.Drovers, 3)));
            Assert.That(three, Is.InRange(alone * 27 / 10, alone * 33 / 10));
            Assert.Greater(helped, three * 11 / 10);
            Assert.Greater(faster, helped);
            // стадо из пяти овец ограничивает выпуск: овца обрастает 75 с
            var few = Hour(Open(6, 4, 3, 0, (UpgradeIds.ApprenticeSpeed, 3)));
            Assert.LessOrEqual(few, 5 * 3600 / 75 * 2000);
        }

        [Test] public void Bottleneck_NamesTheRealReason()
        {
            Bottleneck Of(Farm f) => new Run(f).For(20).F.Crew.Main;
            Assert.AreEqual(Bottleneck.Herd, Of(Open(6, 4, 3, 0, (UpgradeIds.ApprenticeSpeed, 3))));
            Assert.AreEqual(Bottleneck.Feed, Of(Open(6, 1, 3, 95, (UpgradeIds.ApprenticeSpeed, 3))));
            Assert.AreEqual(Bottleneck.Shearing, Of(Open(1, 4, 3, 95)));
            var f = Open(6, 4, 1, 95, (UpgradeIds.ApprenticeSpeed, 3));
            for (var i = 0; i < 6; i++) f.State.Cargo[CrewIds.Station(i)] = 10_000;
            for (var i = 0; i < 100; i++) f.ObserveCrew(200);
            Assert.AreEqual(Bottleneck.Transport, f.Crew.Main);
            Assert.AreEqual(Bottleneck.None, Open(1).Crew.Main);
        }
    }
}
