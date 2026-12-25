using System;
using System.Collections.Generic;
using Strigal.Core;

namespace Strigal.Economy
{
    /// <summary>Что сейчас сдерживает выпуск работников.</summary>
    public enum Bottleneck { None, Herd, Feed, Shearing, Transport }

    /// <summary>
    /// Работники: погонщики приводят овец, подмастерья стригут на своих станциях, грузчики носят шерсть в приёмку.
    /// Здесь только правила и учёт; дорогу и время в пути ведёт сцена. Шерсть до приёмки лежит в контейнере или в руках,
    /// деньги и зачёт появляются один раз, при сдаче.
    /// </summary>
    public sealed partial class Farm
    {
        const int CutAtOnce = 6;
        readonly long[] shearRest = new long[CrewIds.MaxStations];
        readonly List<int> next = new List<int>(CutAtOnce);

        public int Apprentices => (int)Shop.Value(UpgradeIds.Apprentices);
        public int Drovers => (int)Shop.Value(UpgradeIds.Drovers);
        public int Loaders => (int)Shop.Value(UpgradeIds.Loaders);
        public long ContainerGrams => Shop.Value(UpgradeIds.Containers);
        public long LoaderGrams => Shop.Value(UpgradeIds.LoaderCapacity);
        public CrewStats Crew { get; } = new CrewStats();

        /// <summary>Сколько шерсти в контейнере или в руках.</summary>
        public long Cargo(string id) => State.Cargo.TryGetValue(id, out var g) ? g : 0;
        void SetCargo(string id, long grams) { if (grams == 0) State.Cargo.Remove(id); else State.Cargo[id] = grams; }

        /// <summary>В контейнер поместится ещё одна целая овца. Пока нет, новую на станцию не ведут.</summary>
        public bool HasRoom(int station) => ContainerGrams - Cargo(CrewIds.Station(station)) >= Balance.SheepYieldGrams;

        /// <summary>Подмастерье или автостанция стрижёт стоящую овцу ms миллисекунд. Полный контейнер останавливает стрижку, шерсть не теряется.</summary>
        public CutResult StationShear(int station, long ms)
        {
            if (ms < 0) throw new ArgumentOutOfRangeException(nameof(ms));
            var id = CrewIds.Station(station);
            var s = On(id);
            if (!StationOpen(station) || s == null) { shearRest[station] = 0; return default; }
            // доли единицы переносятся, поэтому итог не зависит от частоты кадров
            var auto = IsAuto(station);
            var work = FullWool * ms * (100 + Shop.Value(auto ? UpgradeIds.AutoSpeed : UpgradeIds.ApprenticeSpeed)) + shearRest[station];
            var per = (auto ? Balance.AutoShearMs : Balance.ApprenticeShearMs) * 100;
            var units = work / per;
            shearRest[station] = work % per;
            long total = 0;
            while (units > 0)
            {
                next.Clear();
                for (var i = 0; i < s.Wool.Length && next.Count < CutAtOnce; i++) if (s.Wool[i] > 0) next.Add(i);
                long here = 0;
                foreach (var i in next) here += s.Wool[i];
                var step = Math.Min(units, here);
                var r = CutInto(s, next, step, ContainerGrams - Cargo(id));
                total += r.Grams;
                if (r.Grams > 0) SetCargo(id, Cargo(id) + r.Grams);
                if (r.Finished) Crew.Shorn++;
                if (r.Finished || r.BagFull) { shearRest[station] = 0; return new CutResult(total, r.BagFull, r.Finished); }
                units -= step;
            }
            return new CutResult(total, false, false);
        }

        /// <summary>Взять шерсть из контейнера в руки. Руки должны быть пустыми.</summary>
        public long TakeWool(int station, string worker)
        {
            var id = CrewIds.Station(station);
            if (!CrewIds.IsWorker(worker) || Cargo(worker) > 0) return 0;
            // без грузчиков подмастерье уносит весь свой контейнер
            var take = Math.Min(Cargo(id), !IsAuto(station) && worker == CrewIds.Apprentice(station) ? ContainerGrams : LoaderGrams);
            if (take <= 0) return 0;
            SetCargo(id, Cargo(id) - take);
            SetCargo(worker, take);
            return take;
        }

        /// <summary>Сдать шерсть из рук. Второй вызов подряд ничего не начисляет.</summary>
        public Delivery DeliverWool(string worker)
        {
            if (!CrewIds.IsWorker(worker)) return default;
            var d = Accept(Cargo(worker));
            SetCargo(worker, 0);
            Crew.Delivered += d.Grams;
            return d;
        }

        /// <summary>Есть обычная овца, которую можно вести.</summary>
        public bool AnyReady() { foreach (var s in State.Sheep) if (s.State == SheepState.ReadyNormal && !s.Golden) return true; return false; }

        /// <summary>Учёт простоев за шаг времени.</summary>
        public void ObserveCrew(long ms)
        {
            Crew.Advance(ms);
            var ready = AnyReady();
            for (var i = 0; i < CrewIds.MaxStations; i++)
            {
                if (!StationOpen(i)) continue;
                var busy = On(CrewIds.Station(i)) != null;
                if (!HasRoom(i) && (!busy || ContainerGrams == Cargo(CrewIds.Station(i)))) Crew.Add(Bottleneck.Transport, ms);
                else if (busy) Crew.Add(Bottleneck.Shearing, ms);
                else Crew.Add(ready ? Bottleneck.Feed : Bottleneck.Herd, ms);
            }
        }
    }

    /// <summary>Выпуск и простои работников за последнюю минуту. В сейв не входит.</summary>
    public sealed class CrewStats
    {
        const int Buckets = 6, BucketMs = 10_000;
        readonly long[,] time = new long[Buckets, 5];
        readonly long[] shorn = new long[Buckets], delivered = new long[Buckets];
        int at;
        long inBucket, observed;

        internal long Shorn { get => shorn[at]; set => shorn[at] = value; }
        internal long Delivered { get => delivered[at]; set => delivered[at] = value; }
        internal void Add(Bottleneck b, long ms) => time[at, (int)b] += ms;
        internal void Advance(long ms)
        {
            observed += ms;
            for (inBucket += ms; inBucket >= BucketMs; inBucket -= BucketMs)
            {
                at = (at + 1) % Buckets;
                shorn[at] = delivered[at] = 0;
                for (var i = 0; i < 5; i++) time[at, i] = 0;
            }
        }

        static long Sum(long[] a) { long s = 0; foreach (var x in a) s += x; return s; }
        public long SheepPerMinute => Sum(shorn);
        public long GramsPerMinute => Sum(delivered);
        /// <summary>Доля времени станций, 0…1000.</summary>
        public long Permille(Bottleneck b)
        {
            long all = 0, mine = 0;
            for (var k = 0; k < Buckets; k++) for (var i = 0; i < 5; i++) { all += time[k, i]; if (i == (int)b) mine += time[k, i]; }
            return all == 0 ? 0 : mine * 1000 / all;
        }

        /// <summary>Главная причина простоя. Если станции почти всегда заняты, выпуск сдерживает сама стрижка.</summary>
        public Bottleneck Main
        {
            get
            {
                if (observed < BucketMs) return Bottleneck.None;
                if (Permille(Bottleneck.Shearing) >= 750) return Bottleneck.Shearing;
                var best = Bottleneck.None;
                foreach (var b in new[] { Bottleneck.Herd, Bottleneck.Feed, Bottleneck.Transport })
                    if (Permille(b) > (best == Bottleneck.None ? 0 : Permille(best))) best = b;
                return best;
            }
        }
    }
}
