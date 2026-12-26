using Strigal.Core;
using Strigal.Gameplay;
using UnityEngine;

namespace Strigal.World
{
    /// <summary>
    /// Подробный вид ближней овцы: модель, руно по сегментам, коллайдер и действие E.
    /// Объектов немного, Herd передаёт их тем овцам, которые сейчас рядом с игроком.
    /// </summary>
    public sealed class SheepActor : Station
    {
        public Herd herd;
        public FleeceView fleece;
        public Transform model;
        public BoxCollider solid;
        [Tooltip("Передняя правая, передняя левая, задняя правая, задняя левая")] public Transform[] legs;
        [Tooltip("Что меняет цвет у золотой")] public Renderer[] woolParts;
        public Material wool, goldWool;

        public SheepAgent Agent { get; private set; }
        public SheepRecord Record => Agent.Record;
        public bool Settled => Agent.Settled;

        public void Bind(SheepAgent agent)
        {
            Agent = agent;
            if (agent == null) { gameObject.SetActive(false); return; }
            stationId = agent.Record.Id;
            solid.enabled = false;
            gameObject.SetActive(true);
            Refresh();
        }

        public override string PromptKey => Record.State == SheepState.Growing ? "sheep.growing" : Record.Golden ? "gold.take" : "sheep.take";
        public override object[] PromptArgs => new object[] { (Record.RegrowMsLeft + 999) / 1000 };
        public override bool PromptIsAction => Record.State != SheepState.Growing;

        public override string Use(PlayerController player)
        {
            if (Record.State != SheepState.ReadyNormal) return "sheep.not_ready";
            if (!herd.InPen(player.transform.position)) return "sheep.enter_pen";
            if (!herd.root.Farm.TryTake(Record)) return "sheep.already";
            Agent.Called(player.transform.position);
            herd.root.Save();
            return Record.Golden ? "gold.taken" : "sheep.taken";
        }

        public void Refresh()
        {
            transform.SetPositionAndRotation(Agent.Position, Agent.Rotation);
            fleece.Wear(herd.root.CurlyWool);
            fleece.Show(Record.Wool, herd.root.Farm.GrowthPermille(Record) / 1000f);
            var material = Record.Golden ? goldWool : wool;
            if (woolParts[0].sharedMaterial != material) foreach (var p in woolParts) p.sharedMaterial = material;
            // пришла туда, где стоит игрок: твёрдой станет, когда он отойдёт
            if (!Agent.Stands) solid.enabled = false;
            else if (!solid.enabled && SheepAgent.Flat(Agent.Position, herd.player.transform.position) > 1.2f) solid.enabled = true;
            model.localPosition = Vector3.up * Agent.Bob;
            for (var i = 0; i < legs.Length; i++) legs[i].localRotation = Quaternion.Euler(Agent.Stride * (i == 0 || i == 3 ? 1 : -1), 0, 0);
        }
    }
}
