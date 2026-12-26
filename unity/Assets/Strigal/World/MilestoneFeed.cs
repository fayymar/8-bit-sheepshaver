using System;
using Strigal.Core;
using Strigal.Economy;
using Strigal.Gameplay;
using UnityEngine;

namespace Strigal.World
{
    /// <summary>
    /// Выдаёт события планов по одному и по порядку. Кто бы ни закрыл план, игрок узнаёт об этом во время игры, а не поверх меню,
    /// и только после сообщения о самой сдаче.
    /// </summary>
    public sealed class MilestoneFeed : MonoBehaviour
    {
        public const float AfterDelivery = 9.5f, Between = 5f;
        public GameRoot root;
        public PlaySession session;
        float wait = AfterDelivery;

        void Update()
        {
            if (session.State != PlayState.Playing || session.Indoors) return;
            var farm = root.Farm;
            if (farm.NextMilestone == null) { wait = AfterDelivery; return; }
            wait -= Time.deltaTime;
            if (wait > 0) return;
            wait = Between;
            var plan = farm.State.MilestonesGiven;
            var id = farm.TakeMilestone();
            root.Save();
            root.Bus.Publish(new MilestoneReached(id));
            if (id == Milestones.Door) root.Bus.Publish(new Notice("milestone.door"));
            else if (plan + 1 < farm.Balance.Plans.Plans.Count)
                root.Bus.Publish(new Notice("milestone.plan", new object[] { new TextKey("plan." + farm.Balance.Plans.Plans[(int)plan].Id), farm.OpenedBy(plan + 2) }));
        }
    }
}
