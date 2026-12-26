using System.Collections.Generic;
using Strigal.Core;
using Strigal.Gameplay;
using UnityEngine;

namespace Strigal.World
{
    /// <summary>Золото на ферме: метка над каждой ждущей овцой, короткий звук при появлении, отдельный стол после открытия.</summary>
    public sealed class GoldSignal : MonoBehaviour
    {
        public GameRoot root;
        public PlaySession session;
        public Herd herd;
        public GameObject place;
        public Mesh mark;
        public Material material;
        readonly List<Matrix4x4> marks = new List<Matrix4x4>();
        AudioSource sound;
        AudioClip chime;
        long seen;

        void Start()
        {
            seen = root.Data.GoldenSeen;
            sound = gameObject.AddComponent<AudioSource>();
            sound.playOnAwake = false;
            chime = Chime();
            place.SetActive(root.Farm.GoldOpen);
        }
        void OnDestroy() { if (chime != null) Destroy(chime); }

        static AudioClip Chime()
        {
            const int rate = 22050;
            var data = new float[rate * 2 / 3];
            for (var i = 0; i < data.Length; i++)
            {
                var t = i / (float)rate;
                for (var n = 0; n < 3; n++)
                {
                    var age = t - n * 0.09f;
                    if (age > 0) data[i] += Mathf.Sin(age * new[] { 1047, 1319, 1568 }[n] * Mathf.PI * 2) * Mathf.Exp(-age * 9) * 0.13f;
                }
            }
            var clip = AudioClip.Create("Gold", data.Length, 1, rate, false);
            clip.SetData(data, 0);
            return clip;
        }

        void Update()
        {
            if (place.activeSelf != root.Farm.GoldOpen) { place.SetActive(root.Farm.GoldOpen); herd.crew.routes.Changed(); }
            if (root.Data.GoldenSeen > seen)
            {
                sound.PlayOneShot(chime, GameSettings.Effects);
                root.Bus.Publish(new Notice(seen == 0 ? "gold.first" : "gold.appeared"));
            }
            seen = root.Data.GoldenSeen;
            if (root.Farm.GoldenWaiting == 0) return;
            marks.Clear();
            foreach (var a in herd.Agents)
                if (a.Record.Golden && a.Record.State == SheepState.ReadyNormal)
                    marks.Add(Matrix4x4.TRS(a.Position + Vector3.up * (1.75f + Mathf.Sin(Time.time * 3) * 0.06f), Quaternion.Euler(0, Time.time * 90, 0), new Vector3(0.24f, 0.36f, 0.24f)));
            Graphics.RenderMeshInstanced(new RenderParams(material) { worldBounds = new Bounds(new Vector3(-15, 0, 4), new Vector3(60, 10, 60)) }, mark, 0, marks);
        }
    }
}
