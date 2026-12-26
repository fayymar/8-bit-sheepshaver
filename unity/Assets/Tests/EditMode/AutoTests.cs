using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using NUnit.Framework;
using Strigal.Core;
using Strigal.Economy;

namespace Strigal.Tests.EditMode
{
    /// <summary>M9: автостанции, лента подачи, конвейер шерсти и долгая работа без человека.</summary>
    public class AutoTests
    {
        internal static BalanceConfig Balance() => BalanceConfig.Parse(File.ReadAllText("Assets/Strigal/Data/Resources/balance.json"));
        const int FirstAuto = CrewIds.MaxHelpers;

        /// <param name="autos">Уровни: автостанции, скорость, лента, конвейер.</param>
        static Farm Open((int stations, int speed, int feed, int wool) autos, int sheep = 0, bool gold = false, params (string id, int level)[] more)
        {
            var d = new SaveData { PlansCompleted = 5 };
            if (gold) { d.Tools.Add(ToolIds.Mechanical); d.Tools.Add(ToolIds.Electric); }
            foreach (var (id, level) in new[]
            {
                (UpgradeIds.AutoStations, autos.stations), (UpgradeIds.AutoSpeed, autos.speed), (UpgradeIds.FeedConveyor, autos.feed), (UpgradeIds.WoolConveyor, autos.wool),
                (UpgradeIds.Sheep, sheep), (UpgradeIds.Pen, 6),
            }.Concat(more)) if (level > 0) d.Upgrades[id] = level;
            return new Farm(d, Balance());
        }
        static long Total(Farm f) => f.State.FactGrams + f.State.BagGrams + f.State.Cargo.Values.Sum();

        /// <summary>Время в пути вместо сцены: лента 7 с, обратно в загон 8 с. Всё остальное — настоящие правила.</summary>
        internal sealed class Run
        {
            public Farm F;
            public long Shorn, Ms;
            readonly Dictionary<string, long> arrive = new Dictionary<string, long>();
            readonly long started;
            public Run(Farm f) { F = f; started = Total(f); }

            public void Step(long ms)
            {
                Ms += ms;
                foreach (var s in F.FeedBelt(ms)) arrive[s.Id] = Ms + 7000;
                foreach (var s in F.State.Sheep)
                {
                    if (F.BeltTarget(s) >= 0) { if (arrive[s.Id] <= Ms) F.TryLeaveBelt(s); }
                    else if (s.State == SheepState.Returning)
                    {
                        if (!arrive.TryGetValue(s.Id + "<", out var at)) arrive[s.Id + "<"] = Ms + 8000;
                        else if (at <= Ms) { arrive.Remove(s.Id + "<"); F.Arrive(s); }
                    }
                }
                for (var i = 0; i < CrewIds.MaxStations; i++) if (F.StationShear(i, ms).Finished) Shorn++;
                F.WoolBelt(ms);
                F.Tick(ms);
                F.ObserveCrew(ms);
            }
            public Run For(int seconds, long step = 100) { for (long t = 0; t < seconds * 1000L; t += step) Step(step); return this; }

            public void Check()
            {
                var begun = F.State.Sheep.Sum(s => s.State == SheepState.OnStation ? s.GramsTaken : 0);
                Assert.AreEqual(Shorn * F.Balance.SheepYieldGrams + begun, Total(F) - started, "wool comes only from sheep");
                Assert.AreEqual(F.State.FactGrams * F.Balance.PriceCoinsPerKg, F.State.Coins * 1000 + F.State.CoinRemainderMilli, "coins come only from the intake");
                var owners = F.State.Sheep.Where(s => s.Owner != "").Select(s => s.Owner).ToList();
                Assert.AreEqual(owners.Count, owners.Distinct().Count(), "one place has one sheep");
                Assert.LessOrEqual(F.State.Cargo.Where(x => CrewIds.IsStation(x.Key)).Select(x => x.Value).DefaultIfEmpty(0).Max(), F.ContainerGrams);
            }
        }

        [Test] public void AutoStation_ShearsInItsOwnTime([Values(0, 4)] int speed)
        {
            var f = Open((1, speed, 1, 0));
            var s = f.FeedBelt(1000)[0];
            Assert.IsTrue(f.TryLeaveBelt(s));
            long ms = 0;
            for (var done = false; !done; ms += 20) { done = f.StationShear(FirstAuto, 20).Finished; Assert.Less(ms, 10_000); }
            Assert.That(ms, Is.InRange(6000 * 95 / (100 + speed * speed * 150 / 16), 6000 * 97 / (100 + speed * speed * 150 / 16) + 40));
            Assert.AreEqual((2000L, 0L), (f.Cargo(CrewIds.Station(FirstAuto)), f.State.Coins));
        }

        [Test] public void Belt_TakesNoMoreThanItsSpeedAndNeed()
        {
            // 60 овец в минуту: одна в секунду, и только пока станциям нужны овцы
            var f = Open((2, 0, 1, 0), 45);
            for (var i = 0; i < 9; i++) Assert.AreEqual(0, f.FeedBelt(100).Count);
            Assert.AreEqual(1, f.FeedBelt(100).Count);
            for (var i = 0; i < 600; i++) f.FeedBelt(100);
            Assert.AreEqual(6, f.OnBelt, "three sheep are enough for one station");
            Assert.AreEqual(new[] { 3, 3 }, f.State.Sheep.Select(f.BeltTarget).Where(x => x >= 0).GroupBy(x => x).Select(g => g.Count()).ToArray());
            // после простоя лента не выхватывает стадо разом
            foreach (var s in f.State.Sheep.Where(x => f.BeltTarget(x) >= 0 && f.BeltAhead(x) == 0).ToArray()) Assert.IsTrue(f.TryLeaveBelt(s));
            for (var i = FirstAuto; i < FirstAuto + 2; i++) while (!f.StationShear(i, 100).Finished) { }
            Assert.LessOrEqual(f.FeedBelt(100).Count, 1);
        }

        [Test] public void NothingAutomaticTouchesGold()
        {
            var f = Open((16, 4, 4, 3), 0, true, (UpgradeIds.Apprentices, 6), (UpgradeIds.Drovers, 4));
            foreach (var s in f.State.Sheep) s.Golden = true;
            for (var i = 0; i < 100; i++) Assert.AreEqual(0, f.FeedBelt(1000).Count);
            Assert.IsTrue(f.State.Sheep.All(s => !f.TryTake(s, CrewIds.Drover(0)) && !f.TryTake(s, CrewIds.Belt(0))));
            // золото и стадо 250 вместе: ни одна золотая не потеряла ни сегмента
            f = Open((16, 4, 4, 3), 245, true, (UpgradeIds.Apprentices, 3), (UpgradeIds.DogNose, 4), (UpgradeIds.Pasture, 5));
            var r = new Run(f);
            for (var i = 0; i < 30; i++)
            {
                r.For(20);
                Assert.IsTrue(f.State.Sheep.Where(s => s.Golden).All(s => s.State == SheepState.ReadyNormal && s.GramsTaken == 0 && s.Wool.All(w => w == SheepRecord.FullSegment)));
                r.Check();
            }
            Assert.AreEqual(f.Balance.GoldWaitingMax, f.GoldenWaiting, "gold waits for the player and does not take the whole herd");
            Assert.Greater(f.Crew.SheepPerMinute, 100);
        }

        [Test] public void FullContainers_StopTheChainAndItGoesOn()
        {
            var f = Open((2, 0, 1, 0), 45);
            var r = new Run(f);
            r.For(300);
            r.Check();
            Assert.AreEqual(20_000, Total(f), "two containers of 10 kg");
            var frozen = SaveCodec.Encode(f.State);
            var belt = f.OnBelt;
            var shorn = r.Shorn;
            r.For(120);
            Assert.AreEqual(shorn, r.Shorn, "no room, no shearing");
            Assert.AreEqual(belt, f.OnBelt);
            Assert.AreEqual(frozen, SaveCodec.Encode(f.State), "a stopped farm loses and gains nothing");
            Assert.AreEqual(Bottleneck.Transport, f.Crew.Main);
            // покупка конвейера запускает всё снова
            f.State.Upgrades[UpgradeIds.WoolConveyor] = 1;
            r.For(120);
            r.Check();
            Assert.Greater(r.Shorn, shorn + 30);
            Assert.Greater(f.State.Coins, 0);
        }

        [Test] public void WoolBelt_KeepsItsSpeedAndPaysOnce()
        {
            // 250 кг в минуту: 4166 г за секунду
            var f = Open((3, 0, 0, 1), 0, false, (UpgradeIds.Containers, 3));
            for (var i = 0; i < 3; i++) f.State.Cargo[CrewIds.Station(FirstAuto + i)] = 90_000 + i;
            Assert.AreEqual(0, f.WoolBelt(1000).Grams, "the first load is still on the way");
            Assert.AreEqual((4166L, 270_003L), (f.Cargo(CrewIds.WoolBelt), Total(f)));
            var d = f.WoolBelt(500);
            Assert.AreEqual(0, d.Grams);
            d = f.WoolBelt(500);
            Assert.AreEqual((4166L, 41L), (d.Grams, d.Coins));
            for (var i = 0; i < 200; i++) f.WoolBelt(1000);
            Assert.AreEqual((270_003L, 2700L, 0), (f.State.FactGrams, f.State.Coins, f.State.Cargo.Count));
            Assert.AreEqual(0, f.WoolBelt(10_000).Grams);
        }

        [Test] public void WoolBelt_DoesNotDependOnFrameRate([Values(7, 33, 250, 1000)] int step)
        {
            var f = Open((3, 0, 0, 1), 0, false, (UpgradeIds.Containers, 3));
            f.State.Cargo[CrewIds.Station(FirstAuto)] = 100_000;
            for (var t = 0; t < 10_000; t += step) f.WoolBelt(Math.Min(step, 10_000 - t));
            Assert.AreEqual((9 * 4166L, 4166L), (f.State.FactGrams, f.Cargo(CrewIds.WoolBelt)));
        }

        /// <summary>Четыре игровых часа без человека, с перезагрузкой каждые десять минут.</summary>
        [Test] public void FourHoursAlone_EveryGramAndCoinIsAccounted()
        {
            var r = new Run(Open((16, 4, 4, 3), 245, true, (UpgradeIds.Pasture, 5), (UpgradeIds.Containers, 3)));
            for (var i = 0; i < 24; i++)
            {
                r.For(600, 250);
                r.Check();
                Assert.AreEqual(250, r.F.State.Sheep.Select(s => s.Id).Distinct().Count());
                Assert.LessOrEqual(r.F.State.FactGrams, 1_500_000L * 10 * (i + 1), "never faster than the wool conveyor");
                r.F = new Farm(SaveCodec.Decode(SaveCodec.Encode(r.F.State)), Balance());
                r.Check();
            }
            Assert.AreEqual(0, r.F.State.BagGrams, "the player did nothing");
            Assert.Greater(r.Shorn, 4 * 60 * 200);
            Console.WriteLine("shorn=" + r.Shorn + " fact_kg=" + r.F.State.FactGrams / 1000 + " coins=" + r.F.State.Coins);
        }

        /// <summary>Разные наборы покупок: каждая ступень добавляет выпуск или хотя бы не мешает.</summary>
        [Test] public void EveryStepOfTheChain_HelpsOrDoesNotHurt()
        {
            long Rate((int, int, int, int) a, int sheep, int pasture)
            {
                var r = new Run(Open(a, sheep, false, (UpgradeIds.Pasture, pasture), (UpgradeIds.Containers, 3)));
                r.For(300);
                var had = Total(r.F);
                r.For(600);
                r.Check();
                return Total(r.F) - had;
            }
            long last = 0;
            foreach (var (a, sheep, pasture) in new[] { ((1, 0, 1, 1), 95, 4), ((4, 0, 1, 1), 95, 4), ((8, 0, 2, 1), 145, 4), ((12, 2, 3, 2), 195, 5), ((16, 4, 4, 3), 245, 5) })
            {
                var now = Rate(a, sheep, pasture);
                Assert.Greater(now, last, a.ToString());
                last = now;
            }
            // стадо из пяти овец не даёт больше, чем может вырасти
            Assert.LessOrEqual(Rate((16, 4, 4, 3), 0, 0), 5 * 600_000 / 75_000 * 2000 + 10_000);
        }
    }
}
