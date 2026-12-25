using System;
using System.Collections;
using System.IO;
using Strigal.Gameplay;
using UnityEngine;
using UnityEngine.Rendering;

namespace Strigal.UI
{
    /// <summary>
    /// Проверка сборки. Включается только аргументом -strigalSmoke &lt;папка&gt; (Windows) или ?smoke=1 в адресе (Web).
    /// Windows: снимает виды от первого лица, меряет кадры и выходит. Web: пишет состояние в консоль, вводом управляет внешний скрипт.
    /// </summary>
    public sealed class SmokeProbe : MonoBehaviour
    {
        public GameRoot root;
        public PlaySession session;
        public PlayerController player;
        public Interactor interactor;
        public Hud hud;
        public Transform[] viewpoints;
        string last;

        IEnumerator Start()
        {
            var args = Environment.GetCommandLineArgs();
            var i = Array.IndexOf(args, "-strigalSmoke");
            var dir = i >= 0 && i + 1 < args.Length ? args[i + 1] : null;
            var web = Application.platform == RuntimePlatform.WebGLPlayer && Application.absoluteURL.Contains("smoke=1");
            if (dir == null && !web) { enabled = false; yield break; }
            // числа в логе с точкой независимо от языка системы
            System.Globalization.CultureInfo.CurrentCulture = System.Globalization.CultureInfo.InvariantCulture;

            var rp = GraphicsSettings.currentRenderPipeline;
            Debug.Log("SMOKE_START unity=" + Application.unityVersion + " platform=" + Application.platform + " pipeline=" + (rp != null ? rp.GetType().Name : "builtin")
                + " version=" + Application.version + " api=" + SystemInfo.graphicsDeviceType + " gpu=" + SystemInfo.graphicsDeviceName);
            var missing = "";
            foreach (var lang in Strigal.Core.Localizer.Languages)
                foreach (var c in Resources.Load<TextAsset>("Localization/" + lang).text)
                    if (c > ' ' && !hud.font.HasCharacter(c) && missing.IndexOf(c) < 0) missing += c;
            Debug.Log("SMOKE_FONT " + hud.font.name + " missing=" + missing.Length);
            yield return new WaitForSecondsRealtime(1f);
            if (!web) yield return Shoot(dir);
            Debug.Log("SMOKE_OK frames=" + Time.frameCount);
            if (!web) Application.Quit(0);
        }

        IEnumerator Shoot(string dir)
        {
            Directory.CreateDirectory(dir);
            yield return Capture(Path.Combine(dir, "start.png"));
            session.CursorLock = new AlwaysLocked();
            session.RequestPlay();
            yield return new WaitForSecondsRealtime(0.5f);
            foreach (var v in viewpoints)
            {
                player.Teleport(v.position, v.eulerAngles.y, Mathf.DeltaAngle(0, v.eulerAngles.x));
                yield return new WaitForSecondsRealtime(0.6f);
                Debug.Log("SMOKE_VIEW " + v.name + " pos=" + player.transform.position.ToString("F2") + " target=" + (interactor.Target != null ? interactor.Target.stationId : "-"));
                yield return Capture(Path.Combine(dir, v.name + ".png"));
            }
            QualitySettings.vSyncCount = 0;
            player.Teleport(viewpoints[0].position, viewpoints[0].eulerAngles.y, 0);
            yield return new WaitForSecondsRealtime(1f);
            float t0 = Time.realtimeSinceStartup, worst = 0;
            var frames = 0;
            while (Time.realtimeSinceStartup - t0 < 5f) { yield return null; frames++; worst = Mathf.Max(worst, Time.unscaledDeltaTime); }
            Debug.Log("SMOKE_FPS avg=" + (frames / (Time.realtimeSinceStartup - t0)).ToString("F0") + " worst_ms=" + (worst * 1000).ToString("F1") + " size=" + Screen.width + "x" + Screen.height + " vsync=off view=" + viewpoints[0].name);
        }

        static IEnumerator Capture(string path)
        {
            ScreenCapture.CaptureScreenshot(path);
            yield return new WaitForSecondsRealtime(0.4f);
        }

        void Update()
        {
            if (Application.platform != RuntimePlatform.WebGLPlayer) return;
            var p = player.transform.position;
            var state = "SMOKE_STATE state=" + session.State + " menu=" + hud.MenuVisible + " lockFailed=" + session.LockFailed + " x=" + p.x.ToString("F1") + " y=" + p.y.ToString("F1") + " z=" + p.z.ToString("F1")
                + " yaw=" + player.Yaw.ToString("F0") + " target=" + (interactor.Target != null ? interactor.Target.stationId : "-")
                + " save=" + root.SaveStatusKey + " used=" + string.Join(",", root.Data.StationsUsed) + " screen=" + Screen.width + "x" + Screen.height;
            if (state == last) return;
            last = state;
            Debug.Log(state);
        }

        sealed class AlwaysLocked : ICursorLock
        {
            public bool IsLocked => true;
            public void Request() { }
            public void Release() { }
        }
    }
}
