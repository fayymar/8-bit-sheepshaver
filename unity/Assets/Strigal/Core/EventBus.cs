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
        public StationUsed(string stationId, string messageKey) { StationId = stationId; MessageKey = messageKey; }
    }
    public readonly struct LanguageChanged { }
    public readonly struct SaveStateChanged { }
}
