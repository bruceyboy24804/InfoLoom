using System;
using System.Collections.Generic;
using System.Linq;
using Colossal.Entities;
using Game;
using Game.Agents;
using Game.Areas;
using Game.Buildings;
using Game.Citizens;
using Game.Common;
using Game.Companies;
using Game.Prefabs;
using Game.Simulation;
using Game.Tools;
using Game.UI;
using Unity.Collections;
using Unity.Entities;

namespace InfoLoomTwo.Systems.LeisureData
{
    /// <summary>
    /// The places citizens go for leisure (parks, restaurants, cinemas ...) and the 1.6.5 leisure districts,
    /// read on the main thread while the Leisure panel is open. Venues are the biggest by visitor capacity;
    /// the type totals cover every venue. Read-only.
    /// </summary>
    public partial class LeisureVenueSystem : GameSystemBase
    {
        // Layout of VenueData rows, mirrored by UI/src/mods/domain/leisureVenues.ts.
        public const int VenueStride = 5;
        public const int VenueVisitors = 0;
        public const int VenueCapacity = 1;
        public const int VenueEfficiency = 2;   // percent
        public const int VenueType = 3;         // LeisureType index, or -1 when the venue has no type
        public const int VenueCategory = 4;     // LeisureCategory: 0 district, 1 player built, 2 commercial

        // Layout of ParkData rows.
        public const int ParkStride = 8;
        public const int ParkStars100 = 0;      // average review score x 100
        public const int ParkVisitors = 1;      // visitors in the latest statistics period
        public const int ParkCapacity = 2;
        public const int ParkReviews = 3;
        public const int ParkLowEfficiencyPct = 4;   // share of recent reviews flagged low efficiency
        public const int ParkAmenitiesPct = 5;       // share flagged amenities not found
        public const int ParkWarnPct = 6;            // the share at which the game shows a warning
        public const int ParkClosed = 7;

        public const int TypeSlots = (int)LeisureType.Count + 1; // the last slot is "no type"
        private const int MaxVenues = 100;
        private const int Percent = 100;

        private NameSystem m_NameSystem;
        private EntityQuery m_ProviderQuery;
        private EntityQuery m_ParkQuery;
        private EntityQuery m_EconomyQuery;
        private EntityQuery m_ConfigQuery;

        public int[] VenueData { get; private set; } = new int[0];
        public string[] VenueNames { get; private set; } = new string[0];
        public int[] TypeVisitors { get; private set; } = new int[TypeSlots];
        public int[] ParkData { get; private set; } = new int[0];
        public string[] ParkNames { get; private set; } = new string[0];
        public bool IsPanelVisible { get; set; }
        /// <summary>Bumped after every recalculation, so the UI system pushes the arrays only when they changed.</summary>
        public int Version { get; private set; }

        private struct Venue
        {
            public Entity Entity;
            public int Visitors;
            public int Capacity;
            public int Efficiency;
            public int Type;
            public int Category;
        }

        protected override void OnCreate()
        {
            base.OnCreate();
            m_NameSystem = World.GetOrCreateSystemManaged<NameSystem>();
            m_ProviderQuery = SystemAPI.QueryBuilder()
                .WithAll<Game.Buildings.LeisureProvider, PrefabRef>()
                .WithNone<Deleted, Temp>()
                .Build();
            m_ParkQuery = SystemAPI.QueryBuilder()
                .WithAll<LeisureDistrict>()
                .WithNone<Deleted, Temp>()
                .Build();
            m_EconomyQuery = SystemAPI.QueryBuilder().WithAll<EconomyParameterData>().Build();
            m_ConfigQuery = SystemAPI.QueryBuilder().WithAll<LeisureConfigData>().Build();
        }

        public override int GetUpdateInterval(SystemUpdatePhase phase)
        {
            // 4096 frames is about every 22 in-game minutes. At 512 the venue table re-sorted under the cursor
            // several times a second at high speed. Opening the panel still recalculates immediately.
            return 4096;
        }

        protected override void OnUpdate()
        {
            if (!IsPanelVisible)
                return;
            Recalculate();
        }

        public void Recalculate()
        {
            ReadVenues();
            ReadParks();
            Version++;
        }

        private void ReadVenues()
        {
            int[] types = new int[TypeSlots];
            if (m_ProviderQuery.IsEmptyIgnoreFilter || m_EconomyQuery.IsEmptyIgnoreFilter)
            {
                TypeVisitors = types;
                VenueData = new int[0];
                VenueNames = new string[0];
                return;
            }

            float mixedRent = m_EconomyQuery.GetSingleton<EconomyParameterData>().m_MixedBuildingCompanyRentPercentage;
            NativeArray<Entity> entities = m_ProviderQuery.ToEntityArray(Allocator.Temp);
            NativeArray<PrefabRef> prefabs = m_ProviderQuery.ToComponentDataArray<PrefabRef>(Allocator.Temp);
            List<Venue> venues = new List<Venue>(entities.Length);
            for (int i = 0; i < entities.Length; i++)
            {
                Entity provider = entities[i];
                Entity prefab = prefabs[i].m_Prefab;
                LeisureUtils.GetProviderVisitors(EntityManager, provider, prefab, mixedRent, out int visitors, out int capacity);

                int type = EntityManager.TryGetComponent(prefab, out LeisureProviderData providerData) ? (int)providerData.m_LeisureType : -1;
                types[type >= 0 && type < (int)LeisureType.Count ? type : TypeSlots - 1] += visitors;

                if (capacity <= 0)
                    continue;
                venues.Add(new Venue
                {
                    Entity = provider,
                    Visitors = visitors,
                    Capacity = capacity,
                    Efficiency = (int)Math.Round(GetEfficiency(provider) * Percent),
                    Type = type,
                    Category = (int)LeisureUtils.GetLeisureCategory(EntityManager, provider),
                });
            }
            entities.Dispose();
            prefabs.Dispose();

            // The biggest venues by capacity: tiny shops would otherwise fill the table.
            List<Venue> shown = venues.OrderByDescending(v => v.Capacity).Take(MaxVenues).ToList();
            int[] data = new int[shown.Count * VenueStride];
            string[] names = new string[shown.Count];
            for (int i = 0; i < shown.Count; i++)
            {
                int o = i * VenueStride;
                data[o + VenueVisitors] = shown[i].Visitors;
                data[o + VenueCapacity] = shown[i].Capacity;
                data[o + VenueEfficiency] = shown[i].Efficiency;
                data[o + VenueType] = shown[i].Type;
                data[o + VenueCategory] = shown[i].Category;
                names[i] = GetVenueName(shown[i].Entity);
            }
            TypeVisitors = types;
            VenueData = data;
            VenueNames = names;
        }

        /// <summary>
        /// A commercial provider is a company with no localized name of its own, so naming it directly gives the
        /// raw "Assets.NAME[...]" key. Use its brand (what vanilla shows), then the building it rents, then itself.
        /// </summary>
        private string GetVenueName(Entity provider)
        {
            if (EntityManager.TryGetComponent(provider, out CompanyData company) && company.m_Brand != Entity.Null)
                return m_NameSystem.GetRenderedLabelName(company.m_Brand);
            if (EntityManager.TryGetComponent(provider, out PropertyRenter renter) && renter.m_Property != Entity.Null)
                return m_NameSystem.GetRenderedLabelName(renter.m_Property);
            return m_NameSystem.GetRenderedLabelName(provider);
        }

        private float GetEfficiency(Entity provider)
        {
            Entity entity = LeisureUtils.GetVisitLocation(EntityManager, provider);
            while (!EntityManager.HasBuffer<Efficiency>(entity) && EntityManager.TryGetComponent(entity, out Owner owner))
                entity = owner.m_Owner;
            return EntityManager.TryGetBuffer(entity, true, out DynamicBuffer<Efficiency> buffer)
                ? BuildingUtils.GetEfficiency(buffer)
                : 1f;
        }

        private void ReadParks()
        {
            if (m_ParkQuery.IsEmptyIgnoreFilter)
            {
                ParkData = new int[0];
                ParkNames = new string[0];
                return;
            }

            int warnPct = m_ConfigQuery.IsEmptyIgnoreFilter
                ? 50
                : (int)Math.Round(m_ConfigQuery.GetSingleton<LeisureConfigData>().m_WarningShareThreshold * Percent);
            NativeArray<Entity> parks = m_ParkQuery.ToEntityArray(Allocator.Temp);
            int[] data = new int[parks.Length * ParkStride];
            string[] names = new string[parks.Length];
            for (int i = 0; i < parks.Length; i++)
            {
                Entity park = parks[i];
                int o = i * ParkStride;
                names[i] = m_NameSystem.GetRenderedLabelName(park);

                if (EntityManager.TryGetBuffer(park, true, out DynamicBuffer<LeisureDistrictReview> reviews) && reviews.Length > 0)
                {
                    data[o + ParkStars100] = (int)Math.Round(LeisureReviewUtils.GetAverageScore(reviews) * Percent);
                    data[o + ParkReviews] = reviews.Length;
                    int lowEfficiency = 0;
                    int amenities = 0;
                    for (int r = 0; r < reviews.Length; r++)
                    {
                        if ((reviews[r].m_Flags & LeisureDistrictReviewFlags.LowEfficiency) != 0) lowEfficiency++;
                        if ((reviews[r].m_Flags & LeisureDistrictReviewFlags.AmenitiesNotFound) != 0) amenities++;
                    }
                    data[o + ParkLowEfficiencyPct] = lowEfficiency * Percent / reviews.Length;
                    data[o + ParkAmenitiesPct] = amenities * Percent / reviews.Length;
                }

                if (EntityManager.TryGetBuffer(park, true, out DynamicBuffer<LeisureDistrictStatistic> stats) && stats.Length > 0)
                {
                    data[o + ParkVisitors] = stats[stats.Length - 1].m_Visitors;
                    data[o + ParkCapacity] = stats[stats.Length - 1].m_Capacity;
                }

                data[o + ParkWarnPct] = warnPct;
                data[o + ParkClosed] = EntityManager.TryGetComponent(park, out LeisureDistrictEconomy economy) && economy.m_ParkClosed ? 1 : 0;
            }
            parks.Dispose();
            ParkData = data;
            ParkNames = names;
        }
    }
}
