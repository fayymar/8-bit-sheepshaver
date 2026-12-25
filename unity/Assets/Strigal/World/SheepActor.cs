using System.Collections.Generic;
using Strigal.Core;
using Strigal.Economy;
using Strigal.Gameplay;
using UnityEngine;

namespace Strigal.World
{
    /// <summary>
    /// Овца в сцене. Состояние хранит SheepRecord, здесь только движение и вид.
    /// За игроком идёт по его следу, поэтому обходит то же, что обошёл он.
    /// </summary>
    public sealed class SheepActor : Station
    {
        const float Gap = 1.5f, WalkSpeed = 4.4f, TurnSpeed = 420f, HopTime = 0.35f;

        public Herd herd;
        public FleeceView fleece;
        public Transform model;
        public BoxCollider solid;

        public SheepRecord Record { get; private set; }
        /// <summary>Овца дошагала до стола и стоит на нём.</summary>
        public bool Settled { get; private set; }
        Vector3 home;
        Quaternion homeRotation;
        readonly List<Vector3> path = new List<Vector3>();
        float hop, walked;
        Vector3 hopFrom;
        SheepState seen;

        Farm Farm => herd.root.Farm;

        public void Bind(SheepRecord record)
        {
            Record = record;
            stationId = record.Id;
            home = transform.position;
            homeRotation = transform.rotation;
            seen = record.State;
            if (seen == SheepState.OnStation) hop = 1;
            Refresh();
        }

        public override string PromptKey => Record.State == SheepState.Growing ? "sheep.growing" : "sheep.take";
        public override object[] PromptArgs => new object[] { (Record.RegrowMsLeft + 999) / 1000 };
        public override bool PromptIsAction => Record.State != SheepState.Growing;

        public override string Use(PlayerController player)
        {
            if (Record.State != SheepState.ReadyNormal) return "sheep.not_ready";
            if (!herd.InPen(player.transform.position)) return "sheep.enter_pen";
            if (!Farm.TryTake(Record)) return "sheep.already";
            path.Clear();
            path.Add(player.transform.position);
            herd.root.Save();
            return "sheep.taken";
        }

        public bool IsWalking => Record.State == SheepState.Reserved || Record.State == SheepState.InTransit || Record.State == SheepState.Returning;

        /// <summary>Кадр овцы. Вызывает Herd, пока идёт игра.</summary>
        public void Step(float dt)
        {
            if (Record.State != seen) { OnStateChanged(seen); seen = Record.State; }
            switch (Record.State)
            {
                case SheepState.Reserved:
                case SheepState.InTransit: Follow(dt); break;
                case SheepState.OnStation: StandOnTable(dt); break;
                case SheepState.Returning: if (Walk(dt, 0)) { transform.rotation = homeRotation; Farm.Arrive(Record); herd.root.SaveSoon(); } break;
            }
            Refresh();
        }

        void OnStateChanged(SheepState from)
        {
            if (Record.State == SheepState.OnStation) { hop = 0; hopFrom = transform.position; Settled = false; }
            if (Record.State != SheepState.Returning) return;
            Settled = false;
            if (from == SheepState.OnStation)
            {
                path.Clear();
                path.AddRange(herd.wayFromTable);
            }
            else
            {
                // отпустили с поводка: назад по пройденному следу
                path.Clear();
                path.AddRange(trail);
                path.Reverse();
            }
            trail.Clear();
            path.Add(home);
        }

        readonly List<Vector3> trail = new List<Vector3>();

        void Follow(float dt)
        {
            var player = herd.player.transform.position;
            if (path.Count == 0 || Flat(path[path.Count - 1], player) > 0.15f) path.Add(player);
            if (trail.Count == 0 || Flat(trail[trail.Count - 1], transform.position) > 0.4f) trail.Add(transform.position);
            Walk(dt, Gap);
            if (Record.State == SheepState.Reserved && Flat(transform.position, player) < Gap + 0.25f) Farm.TryLead(Record);
        }

        static float Flat(Vector3 a, Vector3 b) => new Vector2(a.x - b.x, a.z - b.z).magnitude;

        /// <returns>true, когда путь пройден.</returns>
        bool Walk(float dt, float keepAway)
        {
            // овца не отстаёт от игрока ни с каким улучшением
            var left = WalkSpeed * dt * (1 + System.Math.Max(Farm.Shop.Value(UpgradeIds.WalkSpeed), Farm.Shop.Value(UpgradeIds.LeadSpeed)) / 100f);
            while (path.Count > 0 && left > 0)
            {
                if (keepAway > 0 && Flat(transform.position, herd.player.transform.position) < keepAway) return false;
                var to = path[0];
                to.y = 0;
                var from = transform.position;
                var d = to - from;
                if (d.magnitude <= left) { transform.position = to; left -= d.magnitude; walked += d.magnitude; path.RemoveAt(0); continue; }
                transform.position = from + d.normalized * left;
                walked += left;
                d.y = 0;
                if (d.sqrMagnitude > 1e-4f) transform.rotation = Quaternion.RotateTowards(transform.rotation, Quaternion.LookRotation(d), TurnSpeed * dt);
                left = 0;
            }
            return path.Count == 0;
        }

        void StandOnTable(float dt)
        {
            path.Clear();
            var seat = herd.table.seat;
            hop = Mathf.Min(1, hop + dt / HopTime);
            transform.position = Vector3.Lerp(hopFrom, seat.position, hop) + Vector3.up * (Mathf.Sin(hop * Mathf.PI) * 0.35f);
            transform.rotation = Quaternion.RotateTowards(transform.rotation, seat.rotation, hop < 1 ? TurnSpeed * dt : 360);
            Settled = hop >= 1;
        }

        void Refresh()
        {
            fleece.Show(Record.Wool, Farm.GrowthPermille(Record) / 1000f);
            var stands = Record.State == SheepState.Growing || Record.State == SheepState.ReadyNormal;
            // пришла туда, где стоит игрок: твёрдой станет, когда он отойдёт
            if (!stands) solid.enabled = false;
            else if (!solid.enabled && Flat(transform.position, herd.player.transform.position) > 1.2f) solid.enabled = true;
            if (stands) walked = 0;
            model.localPosition = Vector3.up * (IsWalking ? Mathf.Abs(Mathf.Sin(walked * 5f)) * 0.05f : 0);
        }
    }
}
