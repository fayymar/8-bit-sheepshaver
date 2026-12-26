using Strigal.Core;
using Strigal.Gameplay;
using UnityEngine;

namespace Strigal.World
{
    /// <summary>
    /// Помещение №7. Внутри оно просторнее, чем снаружи, поэтому стоит отдельно под землёй, а дверь переносит игрока.
    /// Пока игрок внутри, ферма стоит. Выйти можно в любой момент до подтверждения финала.
    /// </summary>
    public sealed class RoomSeven : MonoBehaviour
    {
        public GameRoot root;
        public PlaySession session;
        public PlayerController player;
        [Tooltip("Всё помещение: включено, только когда оно нужно")] public GameObject interior;
        public Transform inside, outside;

        public bool Inside => session.Indoors;

        public void Enter()
        {
            if (Inside || !root.Farm.CanEnterRoom) return;
            // овца на поводке внутрь не идёт и возвращается в загон
            if (root.Farm.Led is SheepRecord led) root.Farm.TryRelease(led);
            root.Save();
            interior.SetActive(true);
            session.Indoors = true;
            Move(inside);
            root.Bus.Publish(new Notice("room.entered"));
        }

        public void Leave()
        {
            if (!Inside) return;
            session.Indoors = false;
            Move(outside);
            interior.SetActive(false);
            root.Save();
            root.Bus.Publish(new Notice("room.left"));
        }

        void Move(Transform to)
        {
            Physics.SyncTransforms();
            player.Teleport(to.position, to.eulerAngles.y, 0);
        }
    }
}
