using Strigal.Core;
using Strigal.Gameplay;
using UnityEngine;

namespace Strigal.World
{
    /// <summary>Дверь №7: заперта, пока зачёт не дойдёт до последнего порога, потом открыта всегда. Что за ней, решит сюжет.</summary>
    public sealed class DoorSeven : Station
    {
        const float OpenAngle = 105f, DegreesPerSecond = 40f;
        public GameRoot root;
        public Transform hinge;
        public Renderer lamp;
        public Material locked, open;
        float angle = -1;

        public bool IsOpen => root.Farm.DoorOpen;
        /// <summary>Створка дошла до конца.</summary>
        public bool Settled => angle == (IsOpen ? OpenAngle : 0);
        public override string PromptKey => Key(IsOpen ? "open" : "locked");
        public override bool PromptIsAction => false;
        public override object[] PromptArgs => IsOpen ? null : new object[] { Units.Progress(root.Data.CreditedGrams, Goal, root.Text.Language) };
        long Goal { get { var p = root.Farm.Balance.Plans.Plans; return p[p.Count - 1].ThresholdGrams; } }

        public override string Use(PlayerController player) => null;

        void Update()
        {
            var to = IsOpen ? OpenAngle : 0;
            // после загрузки дверь уже стоит как надо, без повторного открывания
            angle = angle < 0 ? to : Mathf.MoveTowards(angle, to, DegreesPerSecond * Time.deltaTime);
            hinge.localRotation = Quaternion.Euler(0, -angle, 0);
            lamp.sharedMaterial = IsOpen ? open : locked;
        }
    }
}
