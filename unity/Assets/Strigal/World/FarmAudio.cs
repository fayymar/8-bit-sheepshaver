using System;
using System.Collections.Generic;
using Strigal.Core;
using Strigal.Gameplay;
using UnityEngine;

namespace Strigal.World
{
    /// <summary>
    /// Музыка, ветер, птицы, голоса овец и короткие звуки событий. Всё создано кодом: эффекты считаются при запуске,
    /// музыка — заранее, скриптом scripts/v4/m14/music.js. На правила игры звук не влияет.
    /// </summary>
    public sealed class FarmAudio : MonoBehaviour
    {
        const int Rate = 22050;
        const float StepLength = 1.5f, MusicPause = 25;
        public GameRoot root;
        public PlaySession session;
        public PlayerController player;
        public Herd herd;
        public AudioClip music;

        AudioSource musicSource, wind, effects, voice;
        readonly Dictionary<string, AudioClip> clips = new Dictionary<string, AudioClip>();
        readonly List<IDisposable> subs = new List<IDisposable>();
        // свой генератор: случайность звука не должна сдвигать случайность игры
        readonly System.Random random = new System.Random(7);
        Vector3 lastStep;
        float walked, nextBird, nextBleat, musicAt, duck = 1;

        public bool MusicPlaying => musicSource.isPlaying;
        public string LastEffect { get; private set; } = "";
        public IReadOnlyDictionary<string, AudioClip> Clips => clips;

        void Awake()
        {
            musicSource = Source(); wind = Source(); effects = Source(); voice = Source();
            voice.spatialBlend = 1; voice.minDistance = 4; voice.maxDistance = 40;
            voice.transform.SetParent(null, true);
            musicSource.clip = music;
            Make("step", 0.09f, (t, n) => n * Mathf.Exp(-t * 60) * 0.5f, 0.16f);
            Make("gate", 0.5f, (t, n) => (Mathf.Sin(2 * Mathf.PI * (210 + 60 * Mathf.Sin(t * 9)) * t) * 0.10f * Mathf.Sin(Mathf.PI * Mathf.Min(1, t / 0.4f)) + (t > 0.4f ? n * Mathf.Exp(-(t - 0.4f) * 70) * 0.5f : 0)), 0.3f);
            Make("deliver", 0.6f, (t, n) => n * Mathf.Exp(-t * 22) * 0.35f + Bell(t - 0.14f, 1175) * 0.16f + Bell(t - 0.22f, 1568) * 0.16f, 0.5f);
            Make("plan", 2.2f, (t, n) => Bell(t, 523) * 0.14f + Bell(t - 0.16f, 659) * 0.14f + Bell(t - 0.32f, 784) * 0.14f + Bell(t - 0.52f, 1047, 2.5f) * 0.18f, 1);
            Make("mail", 0.5f, (t, n) => Bell(t, 880) * 0.13f + Bell(t - 0.1f, 1109) * 0.13f, 1);
            Make("paper", 0.28f, (t, n) => n * 0.22f * Mathf.Sin(Mathf.PI * t / 0.28f) * (0.6f + 0.4f * Mathf.Sin(t * 95)), 0.6f);
            Make("door", 0.8f, (t, n) => Mathf.Sin(2 * Mathf.PI * 74 * t) * Mathf.Exp(-t * 9) * 0.45f + n * Mathf.Exp(-t * 40) * 0.25f, 0.2f);
            Make("bird0", 0.6f, (t, n) => Chirp(t, 2900, 700, 5), 1);
            Make("bird1", 0.5f, (t, n) => Chirp(t, 3500, -900, 3), 1);
            Make("bird2", 0.9f, (t, n) => Chirp(t, 2300, 400, 4), 1);
            for (var i = 0; i < 3; i++) { var f = 330 + i * 65; Make("bleat" + i, 0.62f, (t, n) => Bleat(t, f), 0.7f); }
            wind.clip = Wind();
            wind.loop = true;
        }

        void OnDestroy()
        {
            foreach (var s in subs) s.Dispose();
            foreach (var c in clips.Values) Destroy(c);
            Destroy(wind.clip);
            if (voice != null) Destroy(voice.gameObject);
        }

        void Start()
        {
            lastStep = player.transform.position;
            nextBird = Time.unscaledTime + 4;
            nextBleat = Time.unscaledTime + 6;
            subs.Add(root.Bus.Subscribe<StationUsed>(e => { var id = EffectOf(e.StationId, e.MessageKey); if (id != null) Play(id); }));
            subs.Add(root.Bus.Subscribe<DocumentOpened>(_ => Play("paper")));
            subs.Add(root.Bus.Subscribe<MilestoneReached>(e => Play("plan")));
            subs.Add(root.Bus.Subscribe<Notice>(e => { if (e.MessageKey == "mail.new") Play("mail"); else if (e.MessageKey == "room.entered" || e.MessageKey == "room.left") Play("door"); }));
        }

        /// <summary>Звук применения станции; null — станция говорит сама или говорить нечего.</summary>
        public static string EffectOf(string station, string message)
        {
            if (station == StationIds.Pen) return "gate";
            if (station == StationIds.Intake) return message.EndsWith(".used", StringComparison.Ordinal) ? null : "deliver";
            return null;
        }

        AudioSource Source()
        {
            var go = new GameObject("Sound");
            go.transform.SetParent(transform, false);
            var s = go.AddComponent<AudioSource>();
            s.playOnAwake = false;
            return s;
        }

        public void Play(string id) { LastEffect = id; effects.pitch = 1; effects.PlayOneShot(clips[id], GameSettings.Effects); }

        void Update()
        {
            var now = Time.unscaledTime;
            // музыка идёт и в меню, между повторами тишина
            if (!musicSource.isPlaying && now >= musicAt && GameSettings.Music > 0) { musicSource.Play(); musicAt = now + music.length + MusicPause; }
            if (GameSettings.Music <= 0 && musicSource.isPlaying) { musicSource.Stop(); musicAt = now; }
            duck = Mathf.MoveTowards(duck, session.Indoors ? 0.45f : 1, Time.unscaledDeltaTime * 0.6f);
            musicSource.volume = 0.34f * GameSettings.Music * duck;

            var outside = session.State == PlayState.Playing && !session.Indoors;
            wind.volume = Mathf.MoveTowards(wind.volume, (outside ? 0.10f : 0.02f) * GameSettings.Effects, Time.unscaledDeltaTime * 0.1f);
            if (!wind.isPlaying) wind.Play();
            Steps();
            if (!outside) { nextBird = Mathf.Max(nextBird, now + 2); return; }
            if (now >= nextBird) { nextBird = now + Range(5, 14); effects.PlayOneShot(clips["bird" + random.Next(3)], 0.35f * GameSettings.Effects); }
            if (now >= nextBleat) { nextBleat = now + Range(6, 15); Bleats(); }
        }

        float Range(float a, float b) => a + (float)random.NextDouble() * (b - a);

        /// <summary>Блеет одна овца из стада, со своего места.</summary>
        void Bleats()
        {
            if (herd.Agents.Count == 0) return;
            var a = herd.Agents[random.Next(herd.Agents.Count)];
            voice.transform.position = a.Position + Vector3.up;
            voice.pitch = Range(0.88f, 1.14f);
            voice.PlayOneShot(clips["bleat" + random.Next(3)], 0.7f * GameSettings.Effects);
        }

        void Steps()
        {
            var p = player.transform.position;
            var d = p - lastStep; d.y = 0;
            lastStep = p;
            if (session.State != PlayState.Playing || d.magnitude > 1) return; // перенос, а не шаг
            walked += d.magnitude;
            if (walked < StepLength) return;
            walked = 0;
            effects.PlayOneShot(clips["step"], Range(0.5f, 0.8f) * GameSettings.Effects);
        }

        static float Bell(float t, float hz, float fall = 7) => t < 0 ? 0 : (Mathf.Sin(2 * Mathf.PI * hz * t) + 0.3f * Mathf.Sin(2 * Mathf.PI * hz * 2.76f * t) * Mathf.Exp(-t * 14)) * Mathf.Exp(-t * fall) * Mathf.Min(1, t * 400);
        static float Chirp(float t, float hz, float sweep, int count)
        {
            var part = t * count / 0.45f;
            if (part >= count) return 0;
            var k = part % 1;
            return Mathf.Sin(2 * Mathf.PI * (hz + sweep * k) * t) * Mathf.Sin(Mathf.PI * k) * 0.10f;
        }
        /// <summary>«Бе-е»: пила с дрожанием, приглушённая двумя резонансами голоса.</summary>
        static float Bleat(float t, float hz)
        {
            var tremble = 1 + 0.45f * Mathf.Sin(2 * Mathf.PI * 13 * t);
            var env = Mathf.Min(1, t / 0.05f) * Mathf.Min(1, (0.62f - t) / 0.2f);
            var s = 0f;
            var f = hz * (1 + 0.03f * Mathf.Sin(2 * Mathf.PI * 13 * t) - 0.12f * t);
            for (var n = 1; n <= 9; n++)
            {
                var h = f * n;
                var voice = Mathf.Exp(-Mathf.Pow((h - 750) / 380, 2)) + 0.6f * Mathf.Exp(-Mathf.Pow((h - 1800) / 450, 2)) + 0.1f;
                s += Mathf.Sin(2 * Mathf.PI * h * t) * voice / Mathf.Sqrt(n);
            }
            return s * env * tremble * 0.11f;
        }

        /// <param name="soft">Сглаживание 0…1: чем меньше, тем глуше.</param>
        void Make(string id, float seconds, Func<float, float, float> wave, float soft)
        {
            var data = new float[(int)(seconds * Rate)];
            var noise = new System.Random(id.Length * 31 + id[0]);
            float low = 0;
            for (var i = 0; i < data.Length; i++)
            {
                low += (wave(i / (float)Rate, (float)noise.NextDouble() * 2 - 1) - low) * soft;
                data[i] = Mathf.Clamp(low, -1, 1) * Mathf.Min(1, (data.Length - i) / 200f);
            }
            var clip = AudioClip.Create(id, data.Length, 1, Rate, false);
            clip.SetData(data, 0);
            clips[id] = clip;
        }

        /// <summary>Ветер без шва: конец плавно переходит в начало.</summary>
        static AudioClip Wind()
        {
            const int rate = 11025, length = rate * 9, blend = rate;
            var raw = new float[length + blend];
            var noise = new System.Random(3);
            float a = 0, b = 0;
            for (var i = 0; i < raw.Length; i++)
            {
                a += ((float)noise.NextDouble() * 2 - 1 - a) * 0.06f;
                b += (a - b) * 0.06f;
                raw[i] = b * 5 * (0.7f + 0.3f * Mathf.Sin(2 * Mathf.PI * i / length * 2));
            }
            var data = new float[length];
            for (var i = 0; i < length; i++) data[i] = Mathf.Clamp(i < blend ? Mathf.Lerp(raw[length + i], raw[i], i / (float)blend) : raw[i], -1, 1);
            var clip = AudioClip.Create("Wind", length, 1, rate, false);
            clip.SetData(data, 0);
            return clip;
        }
    }
}
