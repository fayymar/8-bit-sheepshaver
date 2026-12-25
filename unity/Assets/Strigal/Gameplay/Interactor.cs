using Strigal.Core;
using UnityEngine;

namespace Strigal.Gameplay
{
    /// <summary>Ищет станцию под прицелом и выполняет действие по E.</summary>
    public sealed class Interactor : MonoBehaviour
    {
        public GameRoot root;
        public PlaySession session;
        public PlayerController player;
        /// <summary>Игрок лежит на слое Ignore Raycast: луч из головы иначе может задеть его же капсулу.</summary>
        const int Mask = ~(1 << 2);
        public Station Target { get; private set; }

        void Update()
        {
            Target = null;
            if (session.State != PlayState.Playing) return;
            var head = player.head;
            // препятствие перед станцией закрывает её
            if (Physics.Raycast(head.position, head.forward, out var hit, player.tuning.reach, Mask, QueryTriggerInteraction.Collide))
                Target = hit.collider.GetComponentInParent<Station>();
            if (Target != null && session.Interact.WasPressedThisFrame())
            {
                var key = Target.Use(player);
                root.Bus.Publish(new StationUsed(Target.stationId, key, Target.MessageArgs));
            }
        }
    }
}
