using System;
using System.Collections.Generic;
using System.Linq;
using Strigal.Core;
using Strigal.Economy;

namespace Strigal.Simulation
{
    /// <summary>
    /// Допущения модели: всё, чего в игре ещё нет или что не измерено на человеке. Секунды стрижки и ходьбы сняты с автопроверки M3.
    /// </summary>
    static class Assume
    {
        /// <summary>Замер M3, секунд на овцу без улучшений, по ступеням инструмента.</summary>
        public static readonly double[] MeasuredShearS = { 44.6, 26.6, 17.7, 11.6, 7.5, 4.0 };
        public const double CompletionUnits = 67_200;      // 96% от 70 участков по 1000 единиц
        public const double WalkToSheepS = 3.0, LeadS = 4.6; // цикл M3 минус стрижка: 7,6 с
        public const double IntakeTripS = 4.7, ShopTripS = 5.0;
        public const double ReturnS = 6;                   // овца возвращается в загон сама
        public const double ApprenticeShearS = 24;         // подмастерье, овца без улучшений
        public const double SelfFetchS = 12, SelfDeliverS = 3; // замер M8: 1,64 овцы в минуту в одиночку, 2,50 с погонщиком, 2,56 ещё и с грузчиком; пока нет погонщика и грузчика, подмастерье ходит сам
        public const double DroverTripS = 13;              // погонщик: одна овца за рейс
        public const double LoaderTripS = 20;
        public const double AutoShearS = 6;                // автостанция без улучшений
        public const double ConveyorTransitS = 5;
        public const double DogFetchFactor = 0.8;          // собака подгоняет золотую
        public const int FirstGoldTool = 2;                // золото появляется после третьей ступени инструмента
        public const double PlayerCheckS = 3;
        public static int GoldWaitingMax = 10;             // предел ждущих золотых; 0 — без предела
    }

    enum Policy { Payback, Cheapest, ToolsFirst }

    sealed class Profile
    {
        public string Id, Title;
        /// <summary>Во сколько раз медленнее автопроверки: ходьба и стрижка.</summary>
        public double Handling, Shear;
        /// <summary>Доля времени на письма, осмотр и паузы.</summary>
        public double Idle;
        /// <summary>Доля свободного времени на ручную стрижку обычных овец: с помощниками и с автостанциями.</summary>
        public double ManualHelpers, ManualAuto;
        public double GoldCare;
        public bool Dog;
        public Policy Policy;
        /// <summary>Разброс решений и предпочтение автоматики.</summary>
        public double Noise, AutomationBias = 1;

        public static readonly Profile[] All =
        {
            new Profile { Id = "active", Title = "Активный", Handling = 1.25, Shear = 1.2, Idle = 0.05, ManualHelpers = 0.95, ManualAuto = 0.9, GoldCare = 1, Dog = true, Noise = 0.5 },
            new Profile { Id = "mixed", Title = "Смешанный", Handling = 1.4, Shear = 1.3, Idle = 0.12, ManualHelpers = 0.6, ManualAuto = 0.3, GoldCare = 0.8, Dog = true, Noise = 0.6 },
            new Profile { Id = "automator", Title = "Автоматизатор", Handling = 1.4, Shear = 1.3, Idle = 0.15, ManualHelpers = 0.25, ManualAuto = 0.05, GoldCare = 0.6, Dog = true, Noise = 0.5, AutomationBias = 3 },
            new Profile { Id = "no_gold", Title = "Без собаки и золота", Handling = 1.4, Shear = 1.3, Idle = 0.12, ManualHelpers = 0.6, ManualAuto = 0.3, GoldCare = 0, Dog = false, Noise = 0.6 },
            new Profile { Id = "novice", Title = "Осторожный новичок", Handling = 2.0, Shear = 1.7, Idle = 0.2, ManualHelpers = 0.6, ManualAuto = 0.3, GoldCare = 0.6, Dog = true, Policy = Policy.Cheapest, Noise = 0.3 },
            new Profile { Id = "unoptimal", Title = "Неоптимальный маршрут", Handling = 1.5, Shear = 1.35, Idle = 0.15, ManualHelpers = 0.6, ManualAuto = 0.3, GoldCare = 0.7, Dog = true, Policy = Policy.ToolsFirst, Noise = 0.4 },
            new Profile { Id = "aggressive", Title = "Агрессивный", Handling = 1.1, Shear = 1.1, Idle = 0.02, ManualHelpers = 1, ManualAuto = 1, GoldCare = 1, Dog = true, Noise = 0 },
        };
    }

    /// <summary>Повторяемый генератор: одинаков на любой платформе.</summary>
    sealed class Rng
    {
        ulong s;
        public Rng(ulong seed) { s = seed * 0x9E3779B97F4A7C15UL + 0x1234567; Next(); Next(); }
        public ulong Next() { s ^= s << 13; s ^= s >> 7; s ^= s << 17; return s; }
        public double Unit() => (Next() >> 11) * (1.0 / (1UL << 53));
        public double Spread(double part) => 1 + (Unit() * 2 - 1) * part;
    }

    /// <summary>Скорости всех звеньев при данных покупках. Одни и те же числа используют события и оценка дохода.</summary>
    sealed class Rates
    {
        readonly Func<string, long> value;
        readonly BalanceConfig b;
        readonly Profile p;
        public readonly int Tool;
        public Rates(Shop shop, BalanceConfig b, Profile p, string extra = null)
        {
            this.b = b;
            this.p = p;
            value = id => b.Catalog[id].ValueAt(shop.Level(id) + (id == extra ? 1 : 0));
            for (var i = 5; i > 0; i--) if (value(ToolIds.All[i]) > 0) { Tool = i; break; }
        }

        double Percent(string id) => 1 + value(id) / 100.0;
        public double ShearS
        {
            get
            {
                var stroke = Assume.CompletionUnits / b.Tools[Tool].UnitsPerSecond;
                var overhead = Math.Max(0, Assume.MeasuredShearS[Tool] - stroke);
                overhead *= (1 - 0.4 * value(UpgradeIds.ShearWidth) / 45.0) * (1 - 0.3 * value(UpgradeIds.TableTurn) / 50.0) * (value(UpgradeIds.TableLight) > 0 ? 0.95 : 1);
                return (stroke / Percent(UpgradeIds.ShearSpeed) + overhead) * p.Shear;
            }
        }
        public double FetchS => (Assume.WalkToSheepS / Percent(UpgradeIds.WalkSpeed) + Assume.LeadS / Percent(UpgradeIds.LeadSpeed)) * p.Handling;
        public double GoldFetchS => value(UpgradeIds.DogDelivery) > 0 ? 1 * p.Handling
            : FetchS * (value(UpgradeIds.Dog) > 0 ? Assume.DogFetchFactor / Percent(UpgradeIds.DogTraining) : 1);
        public double IntakeS => Assume.IntakeTripS / Percent(UpgradeIds.WalkSpeed) * p.Handling;
        public double ShopS => Assume.ShopTripS / Percent(UpgradeIds.WalkSpeed) * p.Handling;
        public long Bag => value(UpgradeIds.Bag);
        public int Sheep => (int)value(UpgradeIds.Sheep);
        public double RegrowS => value(UpgradeIds.Pasture) / 1000.0;
        public int Apprentices => (int)value(UpgradeIds.Apprentices);
        public int Autos => (int)value(UpgradeIds.AutoStations);
        public int Drovers => (int)value(UpgradeIds.Drovers);
        public int Loaders => (int)value(UpgradeIds.Loaders);
        public double ApprenticeS => Assume.ApprenticeShearS / Percent(UpgradeIds.ApprenticeSpeed);
        public double AutoS => Assume.AutoShearS / Percent(UpgradeIds.AutoSpeed);
        public double DroverS => Assume.DroverTripS / Percent(UpgradeIds.DroverSpeed);
        public long Container => value(UpgradeIds.Containers);
        public long LoaderCapacity => value(UpgradeIds.LoaderCapacity);
        /// <summary>Овец в минуту.</summary>
        public double FeedConveyor => value(UpgradeIds.FeedConveyor);
        /// <summary>Килограммов в минуту.</summary>
        public double WoolConveyor => value(UpgradeIds.WoolConveyor);
        public double GoldChance => Tool >= Assume.FirstGoldTool ? value(UpgradeIds.DogNose) / 1000.0 : 0;
        public double ManualShare => Autos > 0 ? p.ManualAuto : Apprentices > 0 ? p.ManualHelpers : 1;

        /// <summary>Оценка дохода, монет в минуту: самое узкое звено, стадо общее для ручной и автоматической работы.</summary>
        public double CoinsPerMinute()
        {
            double kg = b.SheepYieldGrams / 1000.0, busy = 1 - p.Idle;
            var sheepPerTrip = Math.Max(1, Bag / b.SheepYieldGrams);
            double chance = GoldChance, care = p.GoldCare;
            // работники: подмастерье сам ходит за овцой и к приёмке, если некому помочь
            var selfS = ApprenticeS + (Drovers > 0 || FeedConveyor > 0 ? 0 : Assume.SelfFetchS) + (Loaders > 0 || WoolConveyor > 0 ? 0 : Assume.SelfDeliverS * b.SheepYieldGrams / Container);
            // подмастерье без свободного погонщика ходит сам, поэтому погонщики только ускоряют их
            var alone = Apprentices * 60 / (ApprenticeS + Assume.SelfFetchS);
            var helped = Apprentices * 60 / ApprenticeS;
            var driven = Drovers * 60 / DroverS;
            var autos = Autos * 60 / AutoS;
            var forAutos = FeedConveyor > 0 ? FeedConveyor : driven;
            var left = FeedConveyor > 0 ? driven : Math.Max(0, driven - autos);
            var helpers = Math.Min(helped, alone + left * (1 - alone / Math.Max(1e-9, helped)));
            var stations = (Loaders > 0 || WoolConveyor > 0 ? helpers : Apprentices * 60 / selfS) + autos;
            var feed = helpers + Math.Min(autos, forAutos);
            var wool = WoolConveyor / kg + Loaders * 60 / Assume.LoaderTripS * Math.Min(LoaderCapacity, Container) / b.SheepYieldGrams;
            if (Loaders == 0 && WoolConveyor == 0) wool = stations;
            var auto = Math.Min(stations, Math.Min(feed, wool));
            var herd = Sheep * 60 / (RegrowS + Assume.ReturnS + 12);
            // золото: сколько появляется и сколько игрок успевает
            var goldS = GoldFetchS + ShearS + Math.Ceiling((double)b.SheepYieldGrams * b.GoldYieldFactor / Bag) * 2 * IntakeS;
            var flow = Math.Min(herd, auto + 60 / (FetchS + ShearS));
            var gold = Math.Min(flow * chance, busy * care * 60 / goldS);
            var free = Math.Max(0, busy - gold * goldS / 60) * ManualShare;
            var manual = free * 60 / (FetchS + ShearS + 2 * IntakeS / sheepPerTrip);
            var normal = Math.Min(herd * (1 - chance), auto + manual);
            return (normal * kg + gold * kg * b.GoldYieldFactor) * b.PriceCoinsPerKg;
        }
    }

    sealed class Purchase { public string Id; public long Level, Cost; public double AtS, BeforeRate, AfterRate, AffordMin; }

    sealed class Result
    {
        public string Profile; public ulong Seed; public bool Finished;
        public double TotalS, FirstPurchaseS, FirstWorkerS = -1, FullAutoS = -1, LongestGapS, LongestGapAtS;
        public readonly double[] PlanS = new double[6];
        public readonly double[] StageIncome = new double[6], StageGoldShare = new double[6], StageAutoShare = new double[6];
        public readonly string[] StageNeck = new string[6];
        public readonly List<Purchase> Purchases = new List<Purchase>();
        public long Earned, Spent, Left, ManualShears, AutoShears, GoldShears, FactGrams;
        public int Unsold, PeakGold;
        public double UnsoldCost, MeanReady, PeakReady;
        public string Hash;
    }
}
