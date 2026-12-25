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
        /// <summary>Овца идёт через проём: калитка пропускает её и потом закрывается сама.</summary>
        public bool Passing { get; private set; }
        public Herd herd;
        public PlayerController visitor;
        float angle;

        public override string PromptKey => Key(IsOpen ? "close" : "open");

        public override string Use(PlayerController player)
        {
            if (IsOpen && doorway.Intersects(player.Body.bounds)) return Key("blocked");
            IsOpen = !IsOpen;
            leaf.isTrigger = IsOpen || Passing;
            return Key(IsOpen ? "opened" : "closed");
        }

        void Update()
        {
            var near = herd.AnyWalkingNear(doorway.center, 2.2f);
            if (near || (Passing && !doorway.Intersects(visitor.Body.bounds))) Passing = near;
            leaf.isTrigger = IsOpen || Passing;
            angle = Mathf.MoveTowards(angle, IsOpen || Passing ? OpenAngle : 0f, DegreesPerSecond * Time.deltaTime);
            hinge.localRotation = Quaternion.Euler(0, -angle, 0);
        }
    }
}
