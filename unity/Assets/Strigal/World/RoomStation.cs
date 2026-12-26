using Strigal.Core;
using Strigal.Gameplay;

namespace Strigal.World
{
    /// <summary>Вход, терминал, стол, машина, рубильник и выход. Экран открывает интерфейс, выход срабатывает сразу.</summary>
    public sealed class RoomStation : Station
    {
        public RoomSeven room;

        public override string Use(PlayerController player)
        {
            if (stationId == RoomIds.Exit) room.Leave();
            else if (stationId == RoomIds.Enter) room.Enter();
            else room.root.Bus.Publish(new DocumentOpened(stationId));
            return null;
        }
    }
}
