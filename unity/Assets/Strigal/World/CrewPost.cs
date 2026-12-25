using Strigal.Core;
using Strigal.Economy;
using Strigal.Gameplay;
using UnityEngine;

namespace Strigal.World
{
    /// <summary>Куда ставят овцу: ручной стол, золотой стол или станция подмастерья.</summary>
    public interface ISheepPlace
    {
        Transform Seat { get; }
        /// <summary>Дорога овцы в загон, дальше по проходу на своё место.</summary>
        Vector3[] WayOut { get; }
    }

    /// <summary>Станция подмастерья с контейнером. Игрок может только посмотреть, сколько шерсти накопилось.</summary>
    public sealed class CrewPost : Station, ISheepPlace
    {
        public GameRoot root;
        public Transform seat, fill;
        public Vector3[] wayOut;
        [Tooltip("Где стоят подмастерье, погонщик с овцой и грузчик")] public Vector3 work, standing, loading;
        public Transform Seat => seat;
        public Vector3[] WayOut => wayOut;

        public override string PromptKey => "crew.post";
        public override object[] PromptArgs => new object[] { new Grams(root.Farm.Cargo(stationId)), new Grams(root.Farm.ContainerGrams) };
        public override bool PromptIsAction => false;
        public override string Use(PlayerController player) => null;

        void Update()
        {
            var part = Mathf.Clamp01(root.Farm.Cargo(stationId) / (float)root.Farm.ContainerGrams);
            fill.localScale = new Vector3(fill.localScale.x, Mathf.Max(0.001f, part) * 0.62f, fill.localScale.z);
            fill.localPosition = new Vector3(fill.localPosition.x, 0.06f + fill.localScale.y / 2, fill.localPosition.z);
        }
    }
}
