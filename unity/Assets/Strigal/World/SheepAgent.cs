using System.Collections.Generic;
using Strigal.Core;
using Strigal.Economy;
using UnityEngine;

namespace Strigal.World
{
    /// <summary>
    /// Овца на ферме без объектов сцены: место, путь и шаг. Правила стада — в SheepRecord и Farm, вид — в SheepActor и FlockRenderer.
    /// За игроком идёт по его следу, поэтому обходит то же, что обошёл он.
    /// </summary>
    public sealed class SheepAgent
    {
        const float Gap = 1.5f, WalkSpeed = 4.4f, TurnSpeed = 420f, HopTime = 0.35f;

        public readonly SheepRecord Record;
        public Vector3 Position { get; private set; }
        public Quaternion Rotation { get; private set; }
        /// <summary>Овца дошагала до стола и стоит на нём.</summary>
        public bool Settled { get; private set; }
        /// <summary>Пройдено с начала пути: от него зависит покачивание.</summary>
        public float Walked { get; private set; }
        public bool IsWalking => Record.State == SheepState.Reserved || Record.State == SheepState.InTransit || Record.State == SheepState.Returning;
        public bool Stands => Record.State == SheepState.Growing || Record.State == SheepState.ReadyNormal;

        readonly Herd herd;
        readonly Vector3 home;
        readonly Quaternion homeRotation;
        readonly List<Vector3> path = new List<Vector3>(), trail = new List<Vector3>();
        float hop;
        Vector3 hopFrom;
        SheepState seen;
        ISheepPlace on;

        public SheepAgent(SheepRecord record, Herd herd, Vector3 home, float yaw)
        {
            Record = record;
            this.herd = herd;
            this.home = Position = home;
            homeRotation = Rotation = Quaternion.Euler(0, yaw, 0);
            seen = record.State;
            if (seen == SheepState.OnStation) { hop = 1; on = herd.PlaceOf(record.Owner); }
        }

        Farm Farm => herd.root.Farm;

        /// <summary>Игрок позвал овцу.</summary>
        public void Called(Vector3 player)
        {
            path.Clear();
            path.Add(player);
        }

        public void Step(float dt)
        {
            if (Record.State != seen) { OnStateChanged(seen); seen = Record.State; }
            switch (Record.State)
            {
                case SheepState.Reserved:
                case SheepState.InTransit: if (Farm.BeltTarget(Record) >= 0) Ride(dt); else Follow(dt); break;
                case SheepState.OnStation: StandOnTable(dt); break;
                case SheepState.Returning: if (Walk(dt, 0)) { Rotation = homeRotation; Farm.Arrive(Record); herd.root.SaveSoon(); } break;
            }
        }

        void OnStateChanged(SheepState from)
        {
            if (Record.State == SheepState.OnStation) { hop = 0; hopFrom = Position; Settled = false; on = herd.PlaceOf(Record.Owner); }
            if (Stands) Walked = 0;
            if (Record.State == SheepState.InTransit && Farm.BeltTarget(Record) >= 0) { path.Clear(); path.AddRange(herd.crew.hall.WayIn(home)); riding = false; }
            if (Record.State != SheepState.Returning) return;
            Settled = false;
            path.Clear();
            if (from == SheepState.OnStation)
            {
                path.AddRange(on.WayOut);
                // по проходу до своего ряда, а не сквозь стадо
                var last = path[path.Count - 1];
                if (home.x < last.x) path.Add(new Vector3(home.x, 0, last.z));
            }
            else
            {
                // отпустили с поводка: назад по пройденному следу
                path.AddRange(trail);
                path.Reverse();
            }
            trail.Clear();
            path.Add(home);
        }

        bool riding;

        /// <summary>По проходу до ленты, по ней наверх и в цех. У станции ждёт, пока та освободится.</summary>
        void Ride(float dt)
        {
            var left = Farm.Balance.FeedBeltMmPerSecond / 1000f * dt;
            var end = herd.crew.hall.Above(herd.crew.posts[Farm.BeltTarget(Record)], Farm.BeltAhead(Record));
            while (left > 0)
            {
                var to = path.Count > 0 ? path[0] : end;
                var d = to - Position;
                if (path.Count == 0 && d.magnitude < 0.02f) break;
                riding = Position.y > 0.05f || to.y > 0.05f;
                var step = Mathf.Min(left, d.magnitude);
                if (step > 0) Position += d.normalized * step;
                if (!riding) Walked += step;
                left -= step;
                d.y = 0;
                if (d.sqrMagnitude > 1e-4f) Rotation = Quaternion.RotateTowards(Rotation, Quaternion.LookRotation(d), TurnSpeed * dt);
                if (step < d.magnitude - 1e-4f) break;
                if (path.Count == 0) break;
                if ((to - Position).sqrMagnitude < 1e-6f) path.RemoveAt(0);
            }
            if (path.Count == 0 && (end - Position).sqrMagnitude < 0.01f) Farm.TryLeaveBelt(Record);
        }

        void Follow(float dt)
        {
            var leader = herd.LeaderOf(Record);
            // собака или работник ещё в пути: овца ждёт на месте
            if (Record.State == SheepState.Reserved && Record.Owner != Farm.PlayerOwner && Flat(Position, leader) > Gap) return;
            if (path.Count == 0 || Flat(path[path.Count - 1], leader) > 0.15f) path.Add(leader);
            if (trail.Count == 0 || Flat(trail[trail.Count - 1], Position) > 0.4f) trail.Add(Position);
            Walk(dt, Gap);
            if (Record.State == SheepState.Reserved && Flat(Position, leader) < Gap + 0.25f) Farm.TryLead(Record);
        }

        public static float Flat(Vector3 a, Vector3 b) => new Vector2(a.x - b.x, a.z - b.z).magnitude;

        /// <returns>true, когда путь пройден.</returns>
        bool Walk(float dt, float keepAway)
        {
            // овца не отстаёт от игрока ни с каким улучшением
            var left = WalkSpeed * dt * (1 + System.Math.Max(Farm.Shop.Value(UpgradeIds.WalkSpeed), System.Math.Max(Farm.Shop.Value(UpgradeIds.LeadSpeed), System.Math.Max(Farm.Shop.Value(UpgradeIds.DogTraining), Farm.Shop.Value(UpgradeIds.DroverSpeed)))) / 100f);
            while (path.Count > 0 && left > 0)
            {
                if (keepAway > 0 && Flat(Position, herd.LeaderOf(Record)) < keepAway) return false;
                var to = path[0];
                to.y = 0;
                var from = Position;
                var d = to - from;
                if (d.magnitude <= left) { Position = to; left -= d.magnitude; Walked += d.magnitude; path.RemoveAt(0); continue; }
                Position = from + d.normalized * left;
                Walked += left;
                d.y = 0;
                if (d.sqrMagnitude > 1e-4f) Rotation = Quaternion.RotateTowards(Rotation, Quaternion.LookRotation(d), TurnSpeed * dt);
                left = 0;
            }
            return path.Count == 0;
        }

        void StandOnTable(float dt)
        {
            path.Clear();
            var seat = on.Seat;
            hop = Mathf.Min(1, hop + dt / HopTime);
            Position = Vector3.Lerp(hopFrom, seat.position, hop) + Vector3.up * (Mathf.Sin(hop * Mathf.PI) * 0.35f);
            Rotation = Quaternion.RotateTowards(Rotation, seat.rotation, hop < 1 ? TurnSpeed * dt : 360);
            Settled = hop >= 1;
        }

        bool OnFoot => IsWalking && !(riding && Record.State == SheepState.InTransit);
        public float Bob => OnFoot ? Mathf.Abs(Mathf.Sin(Walked * 5f)) * 0.05f : 0;
        /// <summary>Взмах ноги в градусах: передняя правая и задняя левая идут вместе.</summary>
        public float Stride => OnFoot ? Mathf.Sin(Walked * 5f) * 20 : 0;
    }
}
