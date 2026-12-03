using Game;
using Game.Agents;
using Game.Areas;
using Game.Buildings;
using Game.Citizens;
using Game.Common;
using Game.Prefabs;
using Game.Tools;
using Unity.Burst;
using Unity.Collections;
using Unity.Entities;

namespace InfoLoomTwo.Systems.LeisureData
{
    /// <summary>
    /// Counts resident citizens by leisure counter and leisure quality (game 1.6.5 leisure rework), plus a few
    /// derived figures the Leisure panel needs. Read-only: runs only while the panel is open.
    /// Named LeisureDataSystem so it does not clash with vanilla Game.Simulation.LeisureSystem.
    /// </summary>
    public partial class LeisureDataSystem : GameSystemBase
    {
        // Layout of m_Results, mirrored by UI/src/mods/domain/leisureData.ts.
        public const int GridSize = 16 * 16;      // [quality * 16 + counter] = citizens
        public const int IndexTotal = 256;         // residents counted
        public const int IndexInZone = 257;        // residents who would roll to seek leisure (counter and wellbeing under the thresholds)
        public const int IndexOnLeisure = 258;     // residents currently carrying a Leisure component
        public const int IndexHappinessX10 = 259;  // sum of the leisure happiness effect * 10
        public const int IndexWellbeingThreshold = 260;
        public const int IndexCounterThreshold = 261;
        public const int IndexCurveStart = 262;     // [262 + w] = leisure happiness effect * 100 at wellbeing w (0..225), from the game curve
        public const int CurveSamples = 15 * 15 + 1;
        public const int ResultsLength = IndexCurveStart + CurveSamples;

        [BurstCompile]
        private partial struct LeisureJob : IJobEntity
        {
            [ReadOnly] public ComponentLookup<Household> m_Households;
            [ReadOnly] public ComponentLookup<PropertyRenter> m_PropertyRenters;
            [ReadOnly] public ComponentLookup<CurrentDistrict> m_CurrentDistricts;
            [ReadOnly] public ComponentLookup<MovingAway> m_MovingAways;
            [ReadOnly] public ComponentLookup<HealthProblem> m_HealthProblems;
            [ReadOnly] public ComponentLookup<Leisure> m_Leisures;

            public LeisureConfigData m_Config;
            public Entity m_SelectedDistrict;
            public NativeArray<int> m_Results;

            private void Execute(Entity entity, in Citizen citizen, in HouseholdMember member)
            {
                Entity household = member.m_Household;

                // Same population rules as the Demographics panel: moved-in local residents only.
                if (!m_Households.TryGetComponent(household, out Household householdData) ||
                    (householdData.m_Flags & HouseholdFlags.MovedIn) == 0)
                    return;
                if ((citizen.m_State & (CitizenFlags.Tourist | CitizenFlags.Commuter)) != 0)
                    return;
                if (m_MovingAways.HasComponent(household))
                    return;
                if (m_HealthProblems.TryGetComponent(entity, out HealthProblem healthProblem) &&
                    CitizenUtils.IsDead(healthProblem))
                    return;
                if (!IsInSelectedDistrict(household))
                    return;

                int counter = citizen.GetLeisureCounter();
                int quality = citizen.GetLeisureQuality();
                int wellbeing = citizen.GetLeisureWellbeing();

                m_Results[quality * 16 + counter]++;
                m_Results[IndexTotal]++;

                if (counter <= m_Config.m_LeisureCounterSeekThreshold && wellbeing < m_Config.m_LeisureWellbeingThreshold)
                    m_Results[IndexInZone]++;

                if (m_Leisures.HasComponent(entity))
                    m_Results[IndexOnLeisure]++;

                m_Results[IndexHappinessX10] += (int)(m_Config.m_LeisureWellbeingCurve.Evaluate(wellbeing) * 10f);
            }

            private bool IsInSelectedDistrict(Entity household)
            {
                if (m_SelectedDistrict == Entity.Null)
                    return true;
                if (!m_PropertyRenters.TryGetComponent(household, out PropertyRenter renter) || renter.m_Property == Entity.Null)
                    return false;
                return m_CurrentDistricts.TryGetComponent(renter.m_Property, out CurrentDistrict district) &&
                       district.m_District == m_SelectedDistrict;
            }
        }

        private EntityQuery m_CitizenQuery;
        private EntityQuery m_ConfigQuery;

        public NativeArray<int> m_Results;
        public Entity SelectedDistrict { get; private set; } = Entity.Null;
        public bool IsPanelVisible { get; set; }

        protected override void OnCreate()
        {
            base.OnCreate();
            m_Results = new NativeArray<int>(ResultsLength, Allocator.Persistent);
            m_CitizenQuery = SystemAPI.QueryBuilder()
                .WithAll<Citizen, HouseholdMember>()
                .WithNone<Deleted, Temp>()
                .Build();
            m_ConfigQuery = SystemAPI.QueryBuilder().WithAll<LeisureConfigData>().Build();
        }

        protected override void OnDestroy()
        {
            if (m_Results.IsCreated)
                m_Results.Dispose();
            base.OnDestroy();
        }

        public override int GetUpdateInterval(SystemUpdatePhase phase)
        {
            return 512;
        }

        protected override void OnUpdate()
        {
            if (!IsPanelVisible)
                return;
            Recalculate();
        }

        public void SetSelectedDistrict(Entity district)
        {
            SelectedDistrict = district;
            if (IsPanelVisible)
                Recalculate();
        }

        /// <summary>Runs the count immediately, outside the update interval. Also used when the panel opens.</summary>
        public void Recalculate()
        {
            for (int i = 0; i < m_Results.Length; i++)
                m_Results[i] = 0;

            // LeisureConfigData only exists in game 1.6.5 and later saves with the prefab loaded.
            if (m_ConfigQuery.IsEmptyIgnoreFilter)
                return;

            LeisureConfigData config = m_ConfigQuery.GetSingleton<LeisureConfigData>();
            m_Results[IndexWellbeingThreshold] = config.m_LeisureWellbeingThreshold;
            m_Results[IndexCounterThreshold] = config.m_LeisureCounterSeekThreshold;
            for (int w = 0; w < CurveSamples; w++)
                m_Results[IndexCurveStart + w] = (int)System.Math.Round(config.m_LeisureWellbeingCurve.Evaluate(w) * 100f);

            LeisureJob job = new LeisureJob
            {
                m_Households = SystemAPI.GetComponentLookup<Household>(true),
                m_PropertyRenters = SystemAPI.GetComponentLookup<PropertyRenter>(true),
                m_CurrentDistricts = SystemAPI.GetComponentLookup<CurrentDistrict>(true),
                m_MovingAways = SystemAPI.GetComponentLookup<MovingAway>(true),
                m_HealthProblems = SystemAPI.GetComponentLookup<HealthProblem>(true),
                m_Leisures = SystemAPI.GetComponentLookup<Leisure>(true),
                m_Config = config,
                m_SelectedDistrict = SelectedDistrict,
                m_Results = m_Results,
            };
            Dependency = job.Schedule(m_CitizenQuery, Dependency);
            Dependency.Complete();
        }
    }
}
