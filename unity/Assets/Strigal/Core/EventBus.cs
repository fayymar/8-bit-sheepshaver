using System;
using System.Collections.Generic;

namespace Strigal.Core
{
    /// <summary>События между логикой и представлением. Подписку снимает Dispose.</summary>
    public sealed class EventBus
    {
        readonly Dictionary<Type, Delegate> handlers = new Dictionary<Type, Delegate>();

        public IDisposable Subscribe<T>(Action<T> handler)
        {
            handlers.TryGetValue(typeof(T), out var current);
            handlers[typeof(T)] = Delegate.Combine(current, handler);
            return new Subscription(() => handlers[typeof(T)] = Delegate.Remove(handlers[typeof(T)], handler));
        }

        public void Publish<T>(T message)
        {
            if (handlers.TryGetValue(typeof(T), out var d)) (d as Action<T>)?.Invoke(message);
        }

        sealed class Subscription : IDisposable
        {
            Action undo;
            public Subscription(Action undo) { this.undo = undo; }
            public void Dispose() { undo?.Invoke(); undo = null; }
        }
    }

    public readonly struct StationUsed
    {
        public readonly string StationId, MessageKey;
        public readonly object[] Args;
        public StationUsed(string stationId, string messageKey, object[] args = null) { StationId = stationId; MessageKey = messageKey; Args = args; }
    }
    /// <summary>Короткое сообщение игроку.</summary>
    public readonly struct Notice
    {
        public readonly string MessageKey;
        public readonly object[] Args;
        public Notice(string messageKey, object[] args = null) { MessageKey = messageKey; Args = args; }
    }
    /// <summary>Событие плана выдано игроку: письмо или дверь №7. На это подпишется почта.</summary>
    public readonly struct MilestoneReached { public readonly string Id; public MilestoneReached(string id) { Id = id; } }
    /// <summary>Игрок подошёл к предмету помещения №7: пора показать его экран.</summary>
    public readonly struct DocumentOpened { public readonly string Id; public DocumentOpened(string id) { Id = id; } }
    public readonly struct LanguageChanged { }
    public readonly struct SaveStateChanged { }
}
