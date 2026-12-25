using System.Collections.Generic;
using System.Linq;
using Strigal.Core;
using Strigal.Economy;
using Strigal.Gameplay;
using UnityEngine;

namespace Strigal.World
{
    /// <summary>Инструмент в руке: ЛКМ стрижёт овцу на столе, колесо и Z/X крутят стол. Клочки и звук сделаны кодом.</summary>
    [DefaultExecutionOrder(10)]
    public sealed class ShearController : MonoBehaviour
    {
        const float LongCutSave = 5f, TuftEvery = 0.17f, TuftLife = 0.9f;

        public GameRoot root;
        public PlaySession session;
        public PlayerController player;
        public Interactor interactor;
        public Herd herd;
        [Tooltip("По порядку клавиш 1–6")] public ToolView[] tools;
        public Mesh tuftMesh;
        public Material tuftMaterial;

        /// <summary>Идёт срез: кнопка зажата и инструмент касается овцы.</summary>
        public bool Cutting { get; private set; }
        /// <summary>Мотор включён: зажата ЛКМ у стола с овцой, инструмент не ножницы.</summary>
        public bool MotorRunning { get; private set; }
        public ToolView Tool { get; private set; }
        readonly ShearStroke stroke = new ShearStroke();
        readonly List<(Transform t, Vector3 v, float born)> tufts = new List<(Transform, Vector3, float)>();
        AudioSource sound;
        AudioClip snip;
        bool armed, bagFullShown;
        float nextTuft, cutSince, reach, power;
        int tuft;
        Vector3 workTip = new Vector3(0, -0.012f, 0.7f);
        AudioSource motor;
        AudioClip[] hums;

        void Awake()
        {
            sound = gameObject.AddComponent<AudioSource>();
            sound.volume = 0.25f;
            snip = Snip();
            motor = gameObject.AddComponent<AudioSource>();
            motor.loop = true;
            hums = tools.Select(t => t.snips ? null : t.BuildHum()).ToArray();
            for (var i = 0; i < 14; i++)
            {
                var go = new GameObject("Tuft", typeof(MeshFilter), typeof(MeshRenderer));
                go.transform.SetParent(transform, false);
                go.GetComponent<MeshFilter>().sharedMesh = tuftMesh;
                go.GetComponent<MeshRenderer>().sharedMaterial = tuftMaterial;
                go.SetActive(false);
                tufts.Add((go.transform, Vector3.zero, 0));
            }
        }
        void OnDestroy() { Destroy(snip); foreach (var h in hums) if (h != null) Destroy(h); }

        void Start() => ShowTool();

        void ShowTool()
        {
            foreach (var t in tools) { t.gameObject.SetActive(t.toolId == root.Data.SelectedTool); if (t.gameObject.activeSelf) Tool = t; }
            motor.Stop();
            motor.clip = hums[System.Array.IndexOf(tools, Tool)];
            power = 0;
        }

        /// <summary>Два коротких щелчка лезвий с металлическим призвуком.</summary>
        static AudioClip Snip()
        {
            const int rate = 22050;
            var data = new float[rate / 10];
            var noise = new System.Random(1);
            for (var i = 0; i < data.Length; i++)
            {
                var t = i / (float)rate;
                float Click(float at) => t < at ? 0 : Mathf.Exp(-(t - at) * 90) * ((float)noise.NextDouble() * 2 - 1 + 0.5f * Mathf.Sin((t - at) * 2 * Mathf.PI * 3400));
                data[i] = 0.5f * (Click(0) + 0.7f * Click(0.045f));
            }
            var clip = AudioClip.Create("Snip", data.Length, 1, rate, false);
            clip.SetData(data, 0);
            return clip;
        }

        /// <summary>Овца на столе, если игрок смотрит на стол.</summary>
        public SheepActor Sheep
        {
            get
            {
                var s = interactor.Target is ShearingTable ? herd.Of(root.Farm.OnTable) : null;
                return s != null && s.Settled ? s : null;
            }
        }

        void Update()
        {
            FlyTufts();
            pulses = 0;
            Work();
            Pose(Time.deltaTime);
        }

        int pulses;

        void Work()
        {
            if (session.State != PlayState.Playing) { armed = false; StopCut(); return; }
            var dt = Time.deltaTime;
            for (var i = 0; i < session.Slots.Length; i++)
                if (session.Slots[i].WasPressedThisFrame()) Select(i);
            var atTable = interactor.Target is ShearingTable;
            var scroll = atTable ? session.RotateStep.ReadValue<float>() : 0;
            herd.table.Turn(scroll > 0.01f ? 1 : scroll < -0.01f ? -1 : 0, atTable ? session.Rotate.ReadValue<float>() : 0, dt);

            if (session.Shear.WasPressedThisFrame())
            {
                armed = true;
                bagFullShown = false;
                if (interactor.Target is SheepActor) root.Bus.Publish(new Notice("shear.only_table"));
            }
            if (!session.Shear.IsPressed()) armed = false;
            var sheep = Sheep;
            if (!armed || sheep == null) { StopCut(); return; }

            MotorRunning = !Tool.snips;
            var body = sheep.fleece.transform;
            var r = stroke.Advance(root.Farm, FleeceView.ToDomain(body.InverseTransformPoint(player.head.position)),
                FleeceView.ToDomain(body.InverseTransformDirection(player.head.forward)), FleeceView.ToDomain(body.InverseTransformDirection(player.head.right)), dt);
            pulses = stroke.Pulses;
            if (stroke.Contact) workTip.z = stroke.Distance - 0.03f;
            if (r.Finished)
            {
                Puff(sheep.fleece.transform.position + Vector3.up * 0.2f, 6);
                root.Bus.Publish(new Notice("shear.finished"));
                armed = false;
                StopCut();
                root.Save();
                return;
            }
            if (r.BagFull)
            {
                if (!bagFullShown) { root.Bus.Publish(new Notice("shear.bag_full")); root.Save(); }
                bagFullShown = true;
                StopCut();
                return;
            }
            if (!Cutting && stroke.Contact) { Cutting = true; cutSince = Time.time; }
            if (Cutting && Time.time - cutSince > LongCutSave) { cutSince = Time.time; root.SaveSoon(); }
            if (Tool.snips && pulses > 0)
            {
                sound.pitch = Random.Range(0.92f, 1.08f);
                sound.PlayOneShot(snip);
            }
            if (r.Grams > 0 && Time.time >= nextTuft)
            {
                nextTuft = Time.time + TuftEvery;
                Puff(player.head.position + player.head.forward * stroke.Distance, r.Grams > 6 ? 2 : 1);
            }
        }

        /// <summary>Выбор инструмента. Срез прерывается, продолжить можно только новым нажатием ЛКМ.</summary>
        void Select(int slot)
        {
            var tool = root.Farm.Balance.Tools[slot];
            if (!root.Farm.TrySelect(tool)) return;
            armed = false;
            StopCut();
            ShowTool();
            root.SaveSoon();
        }

        /// <summary>Рука: в покое сбоку, при срезе тянется так, что кромка инструмента лежит в точке касания.</summary>
        void Pose(float dt)
        {
            reach = Mathf.MoveTowards(reach, stroke.Contact ? 1 : 0, dt * 7);
            power = Mathf.MoveTowards(power, MotorRunning ? 1 : 0, dt * 6);
            var k = Mathf.SmoothStep(0, 1, reach);
            var shake = MotorRunning ? Tool.shakeMm * 0.001f : 0;
            var tip = Vector3.Lerp(new Vector3(0.13f, -0.19f, 0.64f), workTip, k) + new Vector3(Mathf.Sin(Time.time * 211), Mathf.Sin(Time.time * 173), 0) * shake;
            var forward = Vector3.Slerp(new Vector3(-0.30f, 0.22f, 1).normalized, new Vector3(-0.62f, 0.52f, 0.58f).normalized, k);
            var up = Vector3.Slerp(new Vector3(-0.15f, 1, -0.25f).normalized, new Vector3(-0.2f, 0.45f, -0.87f).normalized, k);
            var rotation = Quaternion.LookRotation(forward, up);
            Tool.transform.localRotation = rotation;
            Tool.transform.localPosition = tip - rotation * Tool.tip;
            Tool.Animate(Tool.snips ? (Cutting ? 1 : 0) : power, pulses, dt);
            if (MotorRunning && !motor.isPlaying) motor.Play();
            if (!MotorRunning && motor.isPlaying) motor.Stop();
            motor.volume = 0.16f * power;
            motor.pitch = Mathf.Lerp(0.6f, stroke.Contact ? 0.94f : 1f, power); // под нагрузкой обороты чуть падают
        }

        void StopCut()
        {
            stroke.Stop();
            MotorRunning = false;
            if (!Cutting) return;
            Cutting = false;
            root.SaveSoon();
        }

        void Puff(Vector3 at, int count)
        {
            for (; count > 0; count--)
            {
                var v = (Random.insideUnitSphere * 0.7f - player.head.forward * 0.5f + Vector3.up * 0.8f);
                var t = tufts[tuft].t;
                t.gameObject.SetActive(true);
                t.position = at;
                t.rotation = Random.rotation;
                t.localScale = Vector3.one * 0.07f; // иначе первый кадр клочок метровый
                tufts[tuft] = (t, v, Time.time);
                tuft = (tuft + 1) % tufts.Count;
            }
        }

        void FlyTufts()
        {
            for (var i = 0; i < tufts.Count; i++)
            {
                var (t, v, born) = tufts[i];
                if (!t.gameObject.activeSelf) continue;
                var age = (Time.time - born) / TuftLife;
                if (age >= 1) { t.gameObject.SetActive(false); continue; }
                v += Vector3.down * (2.5f * Time.deltaTime);
                t.position += v * Time.deltaTime;
                t.localScale = Vector3.one * (0.07f * (1 - age * age));
                tufts[i] = (t, v, born);
            }
        }

        /// <summary>
        /// Для проверок: куда смотреть, чтобы стричь дальше с этого места. false — на видимой стороне шерсти нет.
        /// </summary>
        public bool NextAim(out Vector3 point)
        {
            point = default;
            var sheep = herd.Of(root.Farm.OnTable);
            if (sheep == null || !sheep.Settled) return false;
            var body = sheep.fleece.transform;
            var eye = body.InverseTransformPoint(player.head.position);
            var looking = body.InverseTransformDirection(player.head.forward);
            var best = float.MaxValue;
            for (var i = 0; i < SheepRecord.WoolSegments; i++)
            {
                if (sheep.Record.Wool[i] == 0) continue;
                Vector3 p = FleeceView.ToUnity(Fleece.Position(i)), n = FleeceView.ToUnity(Fleece.Normal(i));
                if (Vector3.Dot(n, (eye - p).normalized) < 0.25f || !Fleece.Hit(FleeceView.ToDomain(eye), FleeceView.ToDomain((p - eye).normalized), out _)) continue;
                var angle = Vector3.Angle(looking, p - eye);
                if (angle >= best) continue;
                best = angle;
                point = body.TransformPoint(p);
            }
            return best < float.MaxValue;
        }
    }
}
