using Strigal.Gameplay;

namespace Strigal.World
{
    /// <summary>Прилавок: E открывает экран магазина.</summary>
    public sealed class ShopCounter : Station
    {
        public PlaySession session;
        public override string Use(PlayerController player)
        {
            session.OpenScreen();
            return null;
        }
    }
}
