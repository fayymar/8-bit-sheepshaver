using System.Collections.Generic;
using Strigal.Core;
using Strigal.Economy;
using Strigal.Gameplay;
using UnityEngine;

namespace Strigal.World
{
    /// <summary>
    /// Собака: ходит за игроком, встаёт у золотой овцы, а с «Подачей золота» сама ведёт её на золотой стол.
    /// Погладить можно в любой момент, на доход это не влияет. Обычных овец и обычный стол не занимает.
    /// </summary>
    [DefaultExecutionOrder(4)]
    public sealed class Dog : Station
    {
        const float RunSpeed = 4.6f, LeadSpeed = 3.2f, JobTimeout = 60, RestAfterFailure = 5, TurnSpeed = 540;

        public GameRoot root;
        public PlaySession session;
        public PlayerController player;
        public Herd herd;
        public Routes routes;
        public ShearingTable goldTable;
        public Transform model, tail;
        [Tooltip("Движения модели: Idle, Idle_2, Walk, Gallop, Eating")] public Animation body;
        public Collider touch;

        List<Vector3> path = new List<Vector3>();
        SheepAgent found;
        float job, rest, reroute, petted = 10;
        AudioSource sound;
        AudioClip bark;
        SheepState step;
        string clip = "";
        float wag;
        public string Clip => clip;

        /// <summary>Хвост поверх движения из модели.</summary>
        void LateUpdate() { if (model.gameObject.activeSelf && session.FarmRuns) tail.Rotate(Vector3.up, wag, Space.World); }

        public bool Leading => root.Farm.DogSheep != null;
        public bool IsMoving => path.Count > 0;
        public string Name => root.Data.DogName != "" ? root.Data.DogName : root.Text["dog.name"];

        public override string PromptKey => "dog.prompt";
        public override object[] PromptArgs => new object[] { Name };

        void Awake()
        {
            sound = gameObject.AddComponent<AudioSource>();
            sound.playOnAwake = false;
            sound.spatialBlend = 1;
            sound.minDistance = 3;
            bark = Bark();
        }
        void OnDestroy() => Destroy(bark);

        static AudioClip Bark()
        {
            const int rate = 22050;
            var data = new float[rate / 6];
            for (var i = 0; i < data.Length; i++)
            {
                var t = i / (float)rate;
                data[i] = Mathf.Clamp(Mathf.Sin(t * (520 - 1400 * t) * Mathf.PI * 2) * 2.2f, -1, 1) * Mathf.Exp(-t * 26) * Mathf.Min(1, t * 200) * 0.35f;
            }
            var clip = AudioClip.Create("Bark", data.Length, 1, rate, false);
            clip.SetData(data, 0);
            return clip;
        }

        public override string Use(PlayerController who)
        {
            petted = 0;
            MessageArgs = new object[] { Name };
            sound.PlayOneShot(bark, GameSettings.Effects);
            return "dog.petted";
        }

        void Update()
        {
            var owned = root.Farm.Shop.Level(UpgradeIds.Dog) > 0;
            if (model.gameObject.activeSelf != owned)
            {
                model.gameObject.SetActive(owned);
                touch.enabled = owned;
                transform.position = player.transform.position - player.transform.forward * 1.5f;
            }
            if (!owned || !session.FarmRuns) return;
            var dt = Mathf.Min(Time.deltaTime, 0.1f);
            petted += dt;
            Think(dt);
            var speed = (Leading && root.Farm.DogSheep.State == SheepState.InTransit ? LeadSpeed : RunSpeed) * (1 + root.Farm.Shop.Value(UpgradeIds.DogTraining) / 100f);
            // ведомая овца не должна потеряться за поворотом
            if (Leading && root.Farm.DogSheep.State == SheepState.InTransit && SheepAgent.Flat(herd.Of(root.Farm.DogSheep).Position, transform.position) > 3.5f) speed = 0;
            Walk(speed * dt, dt);
            var happy = petted < 2;
            wag = Mathf.Sin(Time.time * (happy ? 26 : 8)) * (happy ? 34 : 12);
            model.localPosition = Vector3.up * (happy ? Mathf.Abs(Mathf.Sin(petted * 9)) * 0.1f : 0);
            var move = happy ? "Idle_2" : !IsMoving || speed <= 0 ? "Idle" : speed > 3.6f ? "Gallop" : "Walk";
            if (move != clip) { clip = move; body.CrossFade(move, 0.18f); }
            body[clip].speed = clip == "Walk" ? speed / 1.6f : clip == "Gallop" ? speed / 5.5f : 1;
        }

        void Think(float dt)
        {
            var farm = root.Farm;
            rest -= dt;
            reroute -= dt;
            var led = farm.DogSheep;
            if (led != null) { Deliver(led, dt); return; }

            var gold = Nearest();
            if (gold != null && rest <= 0 && farm.TryTake(gold.Record, Farm.DogOwner))
            {
                job = 0;
                step = SheepState.Reserved;
                Go(Beside(gold));
                root.SaveSoon();
                return;
            }
            if (gold != null)
            {
                if (gold != found) { found = gold; sound.PlayOneShot(bark, GameSettings.Effects); reroute = 0; }
                Approach(Beside(gold), 0.3f);
                return;
            }
            found = null;
            if (SheepAgent.Flat(player.transform.position, transform.position) < 2.2f) { path.Clear(); return; }
            Approach(player.transform.position, 1.8f);
        }

        SheepAgent Nearest()
        {
            SheepAgent best = null;
            foreach (var a in herd.Agents)
                if (a.Record.Golden && a.Record.State == SheepState.ReadyNormal
                    && (best == null || SheepAgent.Flat(a.Position, transform.position) < SheepAgent.Flat(best.Position, transform.position))) best = a;
            // не метаться между двумя: пока найденная ждёт, стоим у неё
            return found != null && found.Record.Golden && found.Record.State == SheepState.ReadyNormal ? found : best;
        }

        /// <summary>Место со стороны прохода.</summary>
        static Vector3 Beside(SheepAgent a) => new Vector3(a.Position.x, 0, a.Position.z + (a.Position.z > PenLayout.AisleZ ? -1 : 1) * 1.05f);

        void Deliver(SheepRecord s, float dt)
        {
            job += dt;
            var farm = root.Farm;
            if (step != s.State && s.State == SheepState.InTransit) Go(goldTable.standing);
            step = s.State;
            if (s.State == SheepState.InTransit && path.Count == 0 && SheepAgent.Flat(herd.Of(s).Position, transform.position) < 2.4f)
            {
                if (!farm.TryPlace(StationIds.GoldTable, Farm.DogOwner)) GiveUp(s);
                else { root.Bus.Publish(new Notice("gold.delivered", new object[] { Name })); sound.PlayOneShot(bark, GameSettings.Effects); }
                root.Save();
            }
            else if (job > JobTimeout) GiveUp(s);
        }

        void GiveUp(SheepRecord s)
        {
            root.Farm.TryRelease(s);
            rest = RestAfterFailure;
            root.SaveSoon();
        }

        void Go(Vector3 to) => path = routes.Find(transform.position, to);

        void Approach(Vector3 to, float near)
        {
            if (SheepAgent.Flat(to, transform.position) < near) { path.Clear(); return; }
            if (reroute > 0) return;
            reroute = 0.5f;
            Go(to);
        }

        void Walk(float left, float dt)
        {
            while (path.Count > 0 && left > 0)
            {
                var d = path[0] - transform.position;
                d.y = 0;
                if (d.sqrMagnitude > 1e-4f) transform.rotation = Quaternion.RotateTowards(transform.rotation, Quaternion.LookRotation(d), TurnSpeed * dt);
                var step = Mathf.Min(left, d.magnitude);
                transform.position += d.normalized * step;
                transform.position = new Vector3(transform.position.x, 0, transform.position.z);
                left -= step;
                if (step >= d.magnitude - 1e-4f) path.RemoveAt(0);
                else break;
            }
        }
    }
}
