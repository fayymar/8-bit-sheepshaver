using System;
using System.Collections.Generic;
using Strigal.Core;

namespace Strigal.Economy
{
    /// <summary>
    /// Автоматика: автостанции стригут сами, лента подаёт к ним овец из загона, конвейер уносит шерсть из контейнеров в приёмку.
    /// Полный контейнер останавливает станцию, за ней ленту; когда место появляется, всё продолжается само.
    /// Дорогу овцы по ленте ведёт сцена, правила и масса — здесь.
    /// </summary>
    public sealed partial class Farm
    {
        /// <summary>Больше овец к одной станции не везут: столько успевает понадобиться за время пути.</summary>
        const int MaxComing = 4;
        const long BeltTripMs = 7500, WoolStepMs = 1000;
        readonly int[] beltTarget = NoTargets();
        readonly long[] beltOrder = new long[CrewIds.BeltSlots];
        readonly List<SheepRecord> taken = new List<SheepRecord>();
        long feedMs, woolMs, beltCount;

        static int[] NoTargets() { var a = new int[CrewIds.BeltSlots]; for (var i = 0; i < a.Length; i++) a[i] = -1; return a; }

        public int AutoStations => (int)Shop.Value(UpgradeIds.AutoStations);
        /// <summary>Овец в минуту, столько лента берёт из загона.</summary>
        public long FeedPerMinute => Shop.Value(UpgradeIds.FeedConveyor);
        /// <summary>Килограммов в минуту.</summary>
        public long WoolKgPerMinute => Shop.Value(UpgradeIds.WoolConveyor);

        public bool IsAuto(int station) => station >= CrewIds.MaxHelpers;
        /// <summary>Станция куплена: сначала номера подмастерьев, за ними автостанции.</summary>
        public bool StationOpen(int station) => IsAuto(station) ? station - CrewIds.MaxHelpers < AutoStations : station < Apprentices;

        bool HasStation(string id) { for (var i = 0; i < CrewIds.MaxStations; i++) if (CrewIds.Station(i) == id) return StationOpen(i); return false; }

        /// <summary>За сколько станция стрижёт целую овцу, мс.</summary>
        public long StationShearMs(int station) => (IsAuto(station) ? Balance.AutoShearMs : Balance.ApprenticeShearMs) * 100 / (100 + Shop.Value(IsAuto(station) ? UpgradeIds.AutoSpeed : UpgradeIds.ApprenticeSpeed));

        /// <summary>Станция, к которой едет овца на ленте; −1, если она не на ленте.</summary>
        public int BeltTarget(SheepRecord s) => CrewIds.BeltSlot(s.Owner) is int slot && slot >= 0 ? beltTarget[slot] : -1;
        /// <summary>Сколько овец едут к той же станции раньше этой.</summary>
        public int BeltAhead(SheepRecord s)
        {
            var slot = CrewIds.BeltSlot(s.Owner);
            var n = 0;
            for (var i = 0; i < beltTarget.Length; i++) if (beltTarget[i] == beltTarget[slot] && beltOrder[i] < beltOrder[slot]) n++;
            return n;
        }
        public int OnBelt { get { var n = 0; foreach (var t in beltTarget) if (t >= 0) n++; return n; } }

        /// <summary>
        /// Взять из загона столько обычных овец, сколько лента успевает за ms и сколько нужно станциям.
        /// Золотых лента не берёт. Возвращает взятых; список действителен до следующего вызова.
        /// </summary>
        public IReadOnlyList<SheepRecord> FeedBelt(long ms)
        {
            if (ms < 0) throw new ArgumentOutOfRangeException(nameof(ms));
            taken.Clear();
            if (FeedPerMinute == 0) return taken;
            feedMs += ms * FeedPerMinute;
            while (feedMs >= 60_000)
            {
                var station = Hungry();
                var slot = Array.IndexOf(beltTarget, -1);
                SheepRecord sheep = null;
                if (station >= 0 && slot >= 0)
                    foreach (var s in State.Sheep) if (s.State == SheepState.ReadyNormal && !s.Golden) { sheep = s; break; }
                // стоящая лента не копит «долг»: после простоя она не выхватит всё стадо разом
                if (sheep == null) { feedMs = Math.Min(feedMs, 60_000); break; }
                feedMs -= 60_000;
                sheep.State = SheepState.InTransit;
                sheep.Owner = CrewIds.Belt(slot);
                beltTarget[slot] = station;
                beltOrder[slot] = ++beltCount;
                taken.Add(sheep);
            }
            return taken;
        }

        /// <summary>Автостанция, которой нужнее всего овца: где едет меньше.</summary>
        int Hungry()
        {
            int best = -1, bestCount = int.MaxValue;
            for (var i = CrewIds.MaxHelpers; i < CrewIds.MaxStations && StationOpen(i); i++)
            {
                if (!HasRoom(i)) continue;
                var coming = On(CrewIds.Station(i)) != null ? 1 : 0;
                foreach (var t in beltTarget) if (t == i) coming++;
                if (coming >= Math.Min(MaxComing, 1 + (BeltTripMs + StationShearMs(i) - 1) / StationShearMs(i)) || coming >= bestCount) continue;
                best = i;
                bestCount = coming;
            }
            return best;
        }

        /// <summary>Овца доехала: поставить её, если станция свободна и в контейнере есть место. Иначе она ждёт на ленте.</summary>
        public bool TryLeaveBelt(SheepRecord s)
        {
            var slot = CrewIds.BeltSlot(s.Owner);
            if (slot < 0 || beltTarget[slot] < 0 || BeltAhead(s) > 0) return false;
            var station = CrewIds.Station(beltTarget[slot]);
            if (On(station) != null || !HasRoom(beltTarget[slot])) return false;
            s.State = SheepState.OnStation;
            s.Owner = station;
            beltTarget[slot] = -1;
            return true;
        }

        /// <summary>
        /// Конвейер шерсти: раз в секунду сдаёт то, что на нём лежит, и берёт следующую порцию из самых полных контейнеров.
        /// Берёт не больше своей скорости и не больше, чем там есть.
        /// </summary>
        public Delivery WoolBelt(long ms)
        {
            if (ms < 0) throw new ArgumentOutOfRangeException(nameof(ms));
            if (WoolKgPerMinute == 0) return default;
            var total = default(Delivery);
            for (woolMs += ms; woolMs >= WoolStepMs; woolMs -= WoolStepMs)
            {
                var d = Accept(Cargo(CrewIds.WoolBelt));
                SetCargo(CrewIds.WoolBelt, 0);
                Crew.Delivered += d.Grams;
                if (d.Grams > 0) total = new Delivery(total.Grams + d.Grams, total.Coins + d.Coins, total.CreditedGrams + d.CreditedGrams, total.Grams == 0 ? d.PlansBefore : total.PlansBefore, d.PlansAfter);
                var room = WoolKgPerMinute * 1000 * WoolStepMs / 60_000;
                while (room > 0)
                {
                    var from = -1;
                    for (var i = 0; i < CrewIds.MaxStations; i++)
                        if (StationOpen(i) && Cargo(CrewIds.Station(i)) > (from < 0 ? 0 : Cargo(CrewIds.Station(from)))) from = i;
                    if (from < 0) break;
                    var id = CrewIds.Station(from);
                    var part = Math.Min(room, Cargo(id));
                    SetCargo(id, Cargo(id) - part);
                    SetCargo(CrewIds.WoolBelt, Cargo(CrewIds.WoolBelt) + part);
                    room -= part;
                }
            }
            return total;
        }
    }
}
