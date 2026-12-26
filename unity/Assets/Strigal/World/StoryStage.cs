using System;
using System.Linq;
using UnityEngine;

namespace Strigal.World
{
    /// <summary>Съёмочная площадка эпилогов: отдельная камера в готовых местах фермы и помещения №7, вечерний свет и реквизит.</summary>
    public sealed class StoryStage : MonoBehaviour
    {
        [Serializable] public struct View { public string name; public Transform at; public bool evening; public GameObject prop; }
        public Camera eye;
        public Light sun;
        public GameObject interior;
        public View[] views;
        [Tooltip("Руки и инструмент игрока: в кадрах эпилога их нет")] public Transform hands;
        public Color eveningSun = new Color(1f, 0.62f, 0.32f), eveningSky = new Color(0.98f, 0.72f, 0.50f), eveningAmbient = new Color(0.92f, 0.68f, 0.62f);

        bool on, interiorWas;
        Renderer[] hidden = Array.Empty<Renderer>();
        Color sunColor, fog, sky, equator, earth;
        Quaternion sunTurn;
        Vector3 from;

        public string Current { get; private set; }

        public void Show(string name)
        {
            var v = views.First(x => x.name == name);
            if (!on)
            {
                on = true;
                interiorWas = interior.activeSelf;
                sunColor = sun.color; sunTurn = sun.transform.rotation; fog = RenderSettings.fogColor; sky = RenderSettings.ambientSkyColor; equator = RenderSettings.ambientEquatorColor; earth = RenderSettings.ambientGroundColor;
                interior.SetActive(true);
                hidden = hands.GetComponentsInChildren<Renderer>().Where(r => r.enabled).ToArray();
                foreach (var r in hidden) r.enabled = false;
                eye.gameObject.SetActive(true);
            }
            Current = name;
            foreach (var x in views) if (x.prop != null) x.prop.SetActive(x.prop == v.prop);
            eye.transform.SetPositionAndRotation(from = v.at.position, v.at.rotation);
            sun.color = v.evening ? eveningSun : sunColor;
            sun.transform.rotation = v.evening ? Quaternion.Euler(14, -60, 0) : sunTurn;
            RenderSettings.fogColor = eye.backgroundColor = v.evening ? eveningSky : fog;
            Ambient(v.evening ? eveningAmbient : Color.white);
        }

        public void Hide()
        {
            if (!on) return;
            on = false;
            Current = null;
            foreach (var x in views) if (x.prop != null) x.prop.SetActive(false);
            sun.color = sunColor; sun.transform.rotation = sunTurn; RenderSettings.fogColor = fog; Ambient(Color.white);
            interior.SetActive(interiorWas);
            foreach (var r in hidden) if (r != null) r.enabled = true;
            eye.gameObject.SetActive(false);
        }

        void Ambient(Color tint) { RenderSettings.ambientSkyColor = sky * tint; RenderSettings.ambientEquatorColor = equator * tint; RenderSettings.ambientGroundColor = earth * tint; }

        /// <summary>Медленный наезд, чтобы кадр не был застывшим.</summary>
        void Update() { if (on && Vector3.Distance(from, eye.transform.position) < 0.5f) eye.transform.position += eye.transform.forward * (0.05f * Time.unscaledDeltaTime); }
    }
}
