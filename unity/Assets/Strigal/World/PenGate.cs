using Strigal.Gameplay;
using UnityEngine;

namespace Strigal.World
{
    /// <summary>Калитка загона: открывается внутрь; открытая створка не мешает ходить, но её можно закрыть.</summary>
    public sealed class PenGate : Station
    {
        const float OpenAngle = 100f, DegreesPerSecond = 240f;

        public Transform hinge;
        public BoxCollider leaf;
        [Tooltip("Проём и дуга створки (мировые координаты): пока игрок здесь, калитка не закрывается")] public Bounds doorway;

        public bool IsOpen { get; private set; }
        float angle;

        public override string PromptKey => Key(IsOpen ? "close" : "open");

        public override string Use(PlayerController player)
        {
            if (IsOpen && doorway.Intersects(player.Body.bounds)) return Key("blocked");
            IsOpen = !IsOpen;
            leaf.isTrigger = IsOpen;
            return Key(IsOpen ? "opened" : "closed");
        }

        void Update()
        {
            angle = Mathf.MoveTowards(angle, IsOpen ? OpenAngle : 0f, DegreesPerSecond * Time.deltaTime);
            hinge.localRotation = Quaternion.Euler(0, -angle, 0);
        }
    }
}
