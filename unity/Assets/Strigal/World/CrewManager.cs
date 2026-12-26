using System.Collections.Generic;
using Strigal.Core;
using Strigal.Economy;
using Strigal.Gameplay;
using UnityEngine;

namespace Strigal.World
{
    /// <summary>
    /// Ведёт работников по ферме: погонщик приводит овцу, подмастерье стрижёт, грузчик носит шерсть в приёмку.
    /// Если свободного погонщика нет, подмастерье идёт за овцой сам; без грузчиков сам носит шерсть. Поэтому новый работник никогда не замедляет остальных. Правила и масса — в Farm.
    /// </summary>
    [DefaultExecutionOrder(4)]
    public sealed class CrewManager : MonoBehaviour
    {
        const float TurnSpeed = 540, Near = 0.12f, LostSheep = 45, SaveSeconds = 10;

        public GameRoot root;
        public PlaySession session;
        public Herd herd;
        public Routes routes;
        [Tooltip("По номерам станций: шесть подмастерьев, затем автостанции")] public CrewPost[] posts;
        public AutoHall hall;
        public CrewWorker droverTemplate, apprenticeTemplate, loaderTemplate;
        [Tooltip("Задняя дверь приёмки")] public Vector3 dock;
        [Tooltip("Где погонщики ждут работы")] public Vector3 rest;

        sealed class Worker
        {
            public string Id;
            public int Index;
            public CrewWorker View;
            public List<Vector3> Path = new List<Vector3>();
            /// <summary>Станция, для которой он сейчас работает; −1, если свободен.</summary>
            public int Post = -1;
            public float Job, Step;
            public SheepState Seen;
            public Vector3 Goal;
            public bool Shearing;
            public Vector3 Position => View.transform.position;
        }
        readonly List<Worker> drovers = new List<Worker>(), apprentices = new List<Worker>(), loaders = new List<Worker>();
        readonly Dictionary<string, Worker> byId = new Dictionary<string, Worker>();
        double ms;
        float saveAt;
        bool changed;

        Farm Farm => root.Farm;
        public int Count => byId.Count;
        public CrewPost PostOf(string station) { foreach (var p in posts) if (p.stationId == station) return p; return null; }
        public Vector3 PositionOf(string worker) => byId.TryGetValue(worker, out var w) ? w.Position : herd.player.transform.position;
        public bool AnyMovingNear(Vector3 p, float distance)
        {
            foreach (var w in byId.Values) if (w.Path.Count > 0 && SheepAgent.Flat(w.Position, p) < distance) return true;
            return false;
        }

        void Awake() { foreach (var t in new[] { droverTemplate, apprenticeTemplate, loaderTemplate }) t.gameObject.SetActive(false); }
        void Start() => Hire();

        void Hire()
        {
            if (hall.Show(Farm)) routes.Changed();
            for (var i = 0; i < posts.Length; i++)
                if (posts[i].gameObject.activeSelf != Farm.StationOpen(i)) { posts[i].gameObject.SetActive(Farm.StationOpen(i)); routes.Changed(); }
            while (apprentices.Count < Farm.Apprentices) Add(apprentices, apprenticeTemplate, CrewIds.Apprentice(apprentices.Count), posts[apprentices.Count].work);
            while (drovers.Count < Farm.Drovers) Add(drovers, droverTemplate, CrewIds.Drover(drovers.Count), rest + new Vector3(0, 0, drovers.Count * 0.9f));
            while (loaders.Count < Farm.Loaders) Add(loaders, loaderTemplate, CrewIds.Loader(loaders.Count), dock + new Vector3(-loaders.Count * 0.9f - 0.9f, 0, 0));
        }

        void Add(List<Worker> list, CrewWorker template, string id, Vector3 at)
        {
            var v = Instantiate(template, transform);
            v.name = id;
            v.transform.position = at;
            v.gameObject.SetActive(true);
            var w = new Worker { Id = id, Index = list.Count, View = v };
            list.Add(w);
            byId.Add(id, w);
        }

        void Update()
        {
            Hire();
            if (!session.FarmRuns || Count == 0) return;
            var dt = Mathf.Min(Time.deltaTime, 0.25f);
            ms += dt * 1000.0;
            var whole = (long)ms;
            ms -= whole;
            foreach (var w in drovers) Drive(w, dt, () => FreePost());
            foreach (var w in apprentices) Apprentice(w, dt, whole);
            foreach (var w in loaders) Load(w, dt);
            foreach (var w in byId.Values) w.View.Pose(w.Step, w.Shearing, Farm.Cargo(w.Id) > 0);
            if (changed && Time.time > saveAt) { saveAt = Time.time + SaveSeconds; changed = false; root.SaveSoon(); }
        }

        /// <summary>Автоматика за шаг времени: лента, автостанции, конвейер и общий учёт. Вызывает Herd, у которого игровые часы.</summary>
        /// <returns>true, если пора сохранить.</returns>
        public bool Machines(long whole)
        {
            Farm.FeedBelt(whole);
            for (var i = CrewIds.MaxHelpers; i < posts.Length && Farm.StationOpen(i); i++)
                if (Farm.On(posts[i].stationId) is SheepRecord s && herd.Of(s).Settled && Farm.StationShear(i, whole).Finished) changed = true;
            var d = Farm.WoolBelt(whole);
            hall.Flow(d.Grams);
            if (d.Grams > 0) { changed = true; Announce(d); }
            if (Farm.Apprentices > 0 || Farm.AutoStations > 0) Farm.ObserveCrew(whole);
            if (!changed || Time.time < saveAt) return false;
            saveAt = Time.time + SaveSeconds;
            changed = false;
            return true;
        }

        void Announce(Delivery d)
        {
            // план мог закрыть и работник: игрок узнаёт об этом сразу
            if (d.PlansAfter > d.PlansBefore) root.Bus.Publish(new Notice(Farm.AllPlansDone ? "crew.all_plans" : "crew.plan_done", new object[] { new TextKey("plan." + Farm.Balance.Plans.Plans[(int)d.PlansAfter - 1].Id) }));
        }

        // ---- погонщик

        /// <summary>
        /// Станция, куда нужна овца: сначала пустая, потом та, где ещё стригут. Автостанция сама за овцой не пойдёт,
        /// поэтому до покупки ленты она первая; с лентой погонщики остаются у подмастерьев.
        /// </summary>
        int FreePost()
        {
            var spare = -1;
            for (var k = 0; k < posts.Length; k++)
            {
                var i = (k + CrewIds.MaxHelpers) % posts.Length;
                if (!Farm.StationOpen(i) || Farm.IsAuto(i) && Farm.FeedPerMinute > 0 || !Farm.HasRoom(i) || Awaited(i)) continue;
                if (Farm.On(posts[i].stationId) == null) return i;
                if (spare < 0) spare = i;
            }
            return spare;
        }
        bool Awaited(int post)
        {
            foreach (var w in drovers) if (w.Post == post) return true;
            foreach (var w in apprentices) if (w.Post == post) return true;
            return false;
        }

        /// <summary>Погонщики выбирают станцию раньше подмастерьев: если к пустой никто не идёт, все погонщики заняты.</summary>
        bool DroverComing(int post) { foreach (var w in drovers) if (w.Post == post) return true; return false; }

        /// <returns>true, если занят делом.</returns>
        bool Drive(Worker w, float dt, System.Func<int> choose)
        {
            w.Shearing = false;
            var s = Farm.On(w.Id);
            if (s == null)
            {
                w.Post = -1;
                var post = choose();
                var a = post < 0 ? null : NextSheep();
                if (a == null || !Farm.TryTake(a.Record, w.Id)) { if (w.Id == CrewIds.Drover(w.Index)) Go(w, rest + new Vector3(0, 0, w.Index * 0.9f)); Walk(w, dt); return false; }
                w.Post = post;
                w.Job = 0;
                w.Seen = SheepState.Reserved;
                Go(w, new Vector3(a.Position.x, 0, a.Position.z + (a.Position.z > PenLayout.AisleZ ? -1 : 1) * 1.05f));
                s = a.Record;
            }
            var agent = herd.Of(s);
            if (s.State == SheepState.Reserved && (w.Job += dt) > LostSheep) { Farm.TryRelease(s); w.Post = -1; return false; }
            var to = posts[w.Post];
            if (s.State == SheepState.InTransit)
            {
                if (w.Seen != SheepState.InTransit) { w.Seen = SheepState.InTransit; Go(w, to.standing); }
                if (w.Path.Count == 0 && SheepAgent.Flat(agent.Position, w.Position) < 2.4f && Farm.TryPlace(to.stationId, w.Id)) { w.Post = -1; changed = true; return true; }
                // овца не должна потеряться за поворотом
                if (SheepAgent.Flat(agent.Position, w.Position) > 3.5f) { w.Step = 0; return true; }
            }
            Walk(w, dt);
            return true;
        }

        /// <summary>Ближайшая к калитке: дорога короче, и она не толкается среди остальных.</summary>
        SheepAgent NextSheep()
        {
            SheepAgent best = null;
            foreach (var a in herd.Agents)
                if (a.Record.State == SheepState.ReadyNormal && !a.Record.Golden && (best == null || a.Position.x > best.Position.x)) best = a;
            return best;
        }

        // ---- подмастерье

        void Apprentice(Worker w, float dt, long whole)
        {
            var post = posts[w.Index];
            if (Farm.Cargo(w.Id) > 0) { Deliver(w, dt); return; }
            var sheep = Farm.On(post.stationId);
            var full = Farm.Cargo(post.stationId) >= Farm.ContainerGrams;
            if (Farm.Loaders == 0 && Farm.On(w.Id) == null && (full || sheep == null && !Farm.HasRoom(w.Index)))
            {
                w.Shearing = false;
                if (Reach(w, post.loading, dt)) { Farm.TakeWool(w.Index, w.Id); changed = true; }
                return;
            }
            if (Farm.On(w.Id) != null || sheep == null && Farm.HasRoom(w.Index) && !DroverComing(w.Index)) { Drive(w, dt, () => w.Index); return; }
            var here = Reach(w, post.work, dt);
            if (here) Face(w, post.seat.position, dt);
            w.Shearing = here && sheep != null && !full && herd.Of(sheep).Settled;
            if (w.Shearing && Farm.StationShear(w.Index, whole).Finished) changed = true;
        }

        // ---- грузчик

        void Load(Worker w, float dt)
        {
            if (Farm.Cargo(w.Id) > 0) { w.Post = -1; Deliver(w, dt); return; }
            if (w.Post < 0)
            {
                var enough = System.Math.Min(Farm.ContainerGrams, Farm.LoaderGrams) / 2;
                for (var i = 0; i < posts.Length; i++)
                {
                    if (!Farm.StationOpen(i)) continue;
                    var here = Farm.Cargo(posts[i].stationId);
                    if (here < enough || loaders.Exists(x => x.Post == i) || w.Post >= 0 && here <= Farm.Cargo(posts[w.Post].stationId)) continue;
                    w.Post = i;
                }
            }
            if (w.Post < 0) { Reach(w, dock + new Vector3(-w.Index * 0.9f - 0.9f, 0, 0), dt); return; }
            if (Reach(w, posts[w.Post].loading, dt)) { Farm.TakeWool(w.Post, w.Id); w.Post = -1; changed = true; }
        }

        void Deliver(Worker w, float dt)
        {
            w.Shearing = false;
            if (!Reach(w, dock, dt)) return;
            var d = Farm.DeliverWool(w.Id);
            changed = true;
            Announce(d);
        }

        // ---- ходьба

        void Go(Worker w, Vector3 to)
        {
            if (w.Goal == to && (w.Path.Count > 0 || SheepAgent.Flat(w.Position, to) < Near)) return;
            w.Goal = to;
            w.Path = SheepAgent.Flat(w.Position, to) < Near ? new List<Vector3>() : routes.Find(w.Position, to);
        }

        bool Reach(Worker w, Vector3 to, float dt)
        {
            Go(w, to);
            Walk(w, dt);
            return w.Path.Count == 0;
        }

        static void Face(Worker w, Vector3 at, float dt)
        {
            var d = at - w.Position;
            d.y = 0;
            if (d.sqrMagnitude > 1e-4f) w.View.transform.rotation = Quaternion.RotateTowards(w.View.transform.rotation, Quaternion.LookRotation(d), TurnSpeed * dt);
        }

        void Walk(Worker w, float dt)
        {
            var speed = Farm.Balance.CrewWalkMmPerSecond / 1000f * (w.Id == CrewIds.Drover(w.Index) ? 1 + Farm.Shop.Value(UpgradeIds.DroverSpeed) / 100f : 1);
            float left = speed * dt, before = left;
            var t = w.View.transform;
            while (w.Path.Count > 0 && left > 0)
            {
                var d = w.Path[0] - t.position;
                d.y = 0;
                Face(w, w.Path[0], dt);
                var step = Mathf.Min(left, d.magnitude);
                t.position += d.normalized * step;
                left -= step;
                if (step >= d.magnitude - 1e-4f) w.Path.RemoveAt(0);
                else break;
            }
            w.Step = before - left;
            if (w.Path.Count == 0 && w.Step < 1e-4f) w.Step = 0;
        }
    }
}
