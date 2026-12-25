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
        const float LongCutSave = 5f, SnipEvery = 0.17f, TuftLife = 0.9f;

        public GameRoot root;
        public PlaySession session;
        public PlayerController player;
        public Interactor interactor;
        public Herd herd;
        public Transform hand;
        public Mesh tuftMesh;
        public Material tuftMaterial;

        /// <summary>Идёт срез: кнопка зажата и инструмент касается овцы.</summary>
        public bool Cutting { get; private set; }
        readonly ShearStroke stroke = new ShearStroke();
        readonly List<(Transform t, Vector3 v, float born)> tufts = new List<(Transform, Vector3, float)>();
        AudioSource sound;
        AudioClip snip;
        bool armed, bagFullShown;
        float nextSnip, cutSince;
        int nextTuft;
        Quaternion handRest;

        void Awake()
        {
            handRest = hand.localRotation;
            sound = gameObject.AddComponent<AudioSource>();
            sound.volume = 0.25f;
            snip = Snip();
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
        void OnDestroy() => Destroy(snip);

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
            if (session.State != PlayState.Playing) { armed = false; StopCut(); return; }
            var dt = Time.deltaTime;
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

            var body = sheep.fleece.transform;
            var r = stroke.Advance(root.Farm, FleeceView.ToDomain(body.InverseTransformPoint(player.head.position)),
                FleeceView.ToDomain(body.InverseTransformDirection(player.head.forward)), dt);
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
            if (r.Grams > 0 && Time.time >= nextSnip)
            {
                nextSnip = Time.time + SnipEvery;
                sound.pitch = Random.Range(0.92f, 1.08f);
                sound.PlayOneShot(snip);
                Puff(player.head.position + player.head.forward * stroke.Distance, 1);
            }
            hand.localRotation = handRest * Quaternion.Euler(0, 0, stroke.Contact ? Mathf.Sin(Time.time * 37f) * 5f : 0);
        }

        void StopCut()
        {
            stroke.Stop();
            hand.localRotation = handRest;
            if (!Cutting) return;
            Cutting = false;
            root.SaveSoon();
        }

        void Puff(Vector3 at, int count)
        {
            for (; count > 0; count--)
            {
                var v = (Random.insideUnitSphere * 0.7f - player.head.forward * 0.5f + Vector3.up * 0.8f);
                var t = tufts[nextTuft].t;
                t.gameObject.SetActive(true);
                t.position = at;
                t.rotation = Random.rotation;
                tufts[nextTuft] = (t, v, Time.time);
                nextTuft = (nextTuft + 1) % tufts.Count;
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
