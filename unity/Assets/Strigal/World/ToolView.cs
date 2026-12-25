using UnityEngine;

namespace Strigal.World
{
    /// <summary>Инструмент в кисти: где рабочая кромка, что движется, как звучит. Начало координат — центр хвата, Z — вперёд.</summary>
    public sealed class ToolView : MonoBehaviour
    {
        public string toolId;
        [Tooltip("Рабочая кромка, м")] public Vector3 tip;
        [Tooltip("Ножницы: две половины. Машинки: верхний нож")] public Transform[] blades;
        [Tooltip("Щёлкает, а не гудит")] public bool snips;
        [Tooltip("Основной тон мотора, Гц")] public float hum = 100;
        [Tooltip("Доля шума зубьев и редуктора")] public float rattle = 0.3f;
        [Tooltip("Дрожь рукояти, мм")] public float shakeMm = 0.6f;
        [Tooltip("Куда входит шланг; пусто — шланга нет")] public Transform hosePort;
        float open;

        /// <param name="power">0 — стоит, 1 — полные обороты.</param>
        public void Animate(float power, int pulses, float dt)
        {
            if (snips)
            {
                if (pulses > 0) open = 0;
                else open = Mathf.MoveTowards(open, 1, dt * 9);
                for (var i = 0; i < blades.Length; i++) blades[i].localRotation = Quaternion.Euler(0, (i == 0 ? -1 : 1) * Mathf.Lerp(0f, power > 0 ? 6.5f : 2f, open), 0);
                return;
            }
            foreach (var b in blades) b.localPosition = Vector3.right * (Mathf.Sin(Time.time * 95f) * 0.0028f * power);
        }

        /// <summary>Гудение мотора на ровное число периодов, чтобы петля не щёлкала.</summary>
        public AudioClip BuildHum()
        {
            const int rate = 22050;
            var periods = Mathf.Max(8, Mathf.RoundToInt(hum * 0.5f));
            var data = new float[Mathf.RoundToInt(rate * periods / hum)];
            var noise = new System.Random(7);
            float smooth = 0;
            for (var i = 0; i < data.Length; i++)
            {
                var a = 2 * Mathf.PI * periods * i / data.Length;
                smooth = Mathf.Lerp(smooth, (float)noise.NextDouble() * 2 - 1, 0.35f);
                var gear = smooth * (0.55f + 0.45f * Mathf.Sin(a * 0.25f * 4));
                data[i] = 0.32f * ((1 - rattle) * (Mathf.Sin(a) + 0.5f * Mathf.Sin(2 * a + 0.4f) + 0.28f * Mathf.Sin(3 * a) + 0.12f * Mathf.Sin(7 * a)) + rattle * gear);
            }
            var clip = AudioClip.Create("Hum " + toolId, data.Length, 1, rate, false);
            clip.SetData(data, 0);
            return clip;
        }
    }
}
