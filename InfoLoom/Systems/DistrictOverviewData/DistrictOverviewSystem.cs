using System.Collections.Generic;
using Colossal.Entities;
using Game;
using Game.Agents;
using Game.Areas;
using Game.Buildings;
using Game.City;
using Game.Citizens;
using Game.Common;
using Game.Companies;
using Game.Economy;
using Game.Net;
using Game.Policies;
using Game.Prefabs;
using Game.Tools;
using Unity.Burst;
using Unity.Collections;
using Unity.Entities;
using Unity.Mathematics;
using Student = Game.Citizens.Student;

namespace InfoLoomTwo.Systems.DistrictOverviewData
{
    /// <summary>
    /// One row of figures per district plus a city-wide row 0, for the District overview panel:
    /// people, economy, buildings, services and policies. Read-only: runs only while the panel is open.
    /// District order is supplied by the UI system so the rows line up with the names it sends alongside.
    /// </summary>
    public partial class DistrictOverviewSystem : GameSystemBase
    {
        // Layout of one row, mirrored by UI/src/mods/domain/districtOverview.ts.
        public const int Stride = 70;

        // People (citizens living in the district).
        public const int Residents = 0;
        public const int HappinessSum = 1;        // sum of Citizen.Happiness (0-100 each), same basis as vanilla's average
        public const int LowLeisure = 2;          // residents inside the leisure "would seek" zone
        public const int AgeChild = 3;            // 3..6: child, teen, adult, elderly
        public const int Education = 7;           // 7..11: uneducated .. highly educated
        public const int Working = 12;
        public const int Studying = 13;
        public const int OtherActivity = 14;

        // Economy.
        public const int Households = 15;
        public const int Wealth = 16;             // 16..20: vanilla HouseholdWealthKey buckets, wretched .. wealthy
        public const int HouseholdRentSum = 21;
        public const int HouseholdRentPayers = 22;
        public const int LandValueSum = 23;       // summed over zoned buildings' road edges, rounded
        public const int LandValueSamples = 24;
        public const int CompaniesCommercial = 25;
        public const int CompaniesIndustrial = 26;
        public const int CompaniesOffice = 27;
        public const int JobsTotal = 28;          // WorkProvider.m_MaxWorkers, companies and city services
        public const int JobsFilled = 29;         // Employee buffer length

        // Buildings and zoning.
        public const int BuildingsResidential = 30;
        public const int BuildingsCommercial = 31;
        public const int BuildingsIndustrial = 32;
        public const int BuildingsOffice = 33;
        public const int BuildingsService = 34;
        public const int BuildingsAbandoned = 35;
        public const int BuildingsCondemned = 36;
        public const int BuildingsOnMarket = 37;  // buildings with space for rent (PropertyOnMarket)
        public const int Dwellings = 38;          // BuildingPropertyData.m_ResidentialProperties
        public const int DwellingsOccupied = 39;  // household renters

        // Services, one slot per Game.City.CityService value.
        public const int ServiceCount = (int)CityService.Count;   // 14
        public const int ServicesInDistrict = 40;                  // 40..53: service buildings standing in the district
        public const int ServicesAssigned = ServicesInDistrict + ServiceCount; // 54..67: buildings restricted to serve it

        public const int AreaSquareMetres = 68;

        [BurstCompile]
        private partial struct CitizenJob : IJobEntity
        {
            [ReadOnly] public ComponentLookup<Household> m_Households;
            [ReadOnly] public ComponentLookup<PropertyRenter> m_PropertyRenters;
            [ReadOnly] public ComponentLookup<CurrentDistrict> m_CurrentDistricts;
            [ReadOnly] public ComponentLookup<MovingAway> m_MovingAways;
            [ReadOnly] public ComponentLookup<HealthProblem> m_HealthProblems;
            [ReadOnly] public ComponentLookup<Worker> m_Workers;
            [ReadOnly] public ComponentLookup<Student> m_Students;
            [ReadOnly] public NativeParallelHashMap<Entity, int> m_RowByDistrict;

            public LeisureConfigData m_LeisureConfig;
            public bool m_HasLeisureConfig;
            public NativeArray<int> m_Results;

            private void Execute(Entity entity, in Citizen citizen, in HouseholdMember member)
            {
                Entity household = member.m_Household;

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

                Add(0, entity, citizen);

                if (m_PropertyRenters.TryGetComponent(household, out PropertyRenter renter) &&
                    renter.m_Property != Entity.Null &&
                    m_CurrentDistricts.TryGetComponent(renter.m_Property, out CurrentDistrict district) &&
                    m_RowByDistrict.TryGetValue(district.m_District, out int row))
                {
                    Add(row, entity, citizen);
                }
            }

            private void Add(int row, Entity entity, in Citizen citizen)
            {
                int o = row * Stride;
                m_Results[o + Residents]++;
                m_Results[o + HappinessSum] += citizen.Happiness;
                m_Results[o + AgeChild + (int)citizen.GetAge()]++;
                m_Results[o + Education + citizen.GetEducationLevel()]++;

                if (m_HasLeisureConfig &&
                    citizen.GetLeisureCounter() <= m_LeisureConfig.m_LeisureCounterSeekThreshold &&
                    citizen.GetLeisureWellbeing() < m_LeisureConfig.m_LeisureWellbeingThreshold)
                    m_Results[o + LowLeisure]++;

                if (m_Workers.HasComponent(entity))
                    m_Results[o + Working]++;
                else if (m_Students.HasComponent(entity))
                    m_Results[o + Studying]++;
                else
                    m_Results[o + OtherActivity]++;
            }
        }

        /// <summary>Households that live in the city: wealth bucket and rent, by the district of their home.</summary>
        [BurstCompile]
        private partial struct HouseholdJob : IJobEntity
        {
            [ReadOnly] public ComponentLookup<CurrentDistrict> m_CurrentDistricts;
            [ReadOnly] public ComponentLookup<MovingAway> m_MovingAways;
            [ReadOnly] public BufferLookup<Resources> m_Resources;
            [ReadOnly] public NativeParallelHashMap<Entity, int> m_RowByDistrict;

            public int4 m_WealthThresholds;       // CitizenHappinessParameterData.m_WealthyMoneyAmount
            public NativeArray<int> m_Results;

            private void Execute(Entity entity, in Household household, in PropertyRenter renter)
            {
                if ((household.m_Flags & HouseholdFlags.MovedIn) == 0 || m_MovingAways.HasComponent(entity))
                    return;
                if (renter.m_Property == Entity.Null || !m_Resources.TryGetBuffer(entity, out DynamicBuffer<Resources> resources))
                    return;

                // Same bucketing as vanilla's CitizenUIUtils.GetHouseholdWealthKey.
                int wealth = EconomyUtils.GetHouseholdTotalWealth(household, resources);
                int bucket = wealth < m_WealthThresholds.x ? 0
                    : wealth < m_WealthThresholds.y ? 1
                    : wealth < m_WealthThresholds.z ? 2
                    : wealth < m_WealthThresholds.w ? 3
                    : 4;

                Add(0, bucket, renter.m_Rent);
                if (m_CurrentDistricts.TryGetComponent(renter.m_Property, out CurrentDistrict district) &&
                    m_RowByDistrict.TryGetValue(district.m_District, out int row))
                    Add(row, bucket, renter.m_Rent);
            }

            private void Add(int row, int bucket, int rent)
            {
                int o = row * Stride;
                m_Results[o + Households]++;
                m_Results[o + Wealth + bucket]++;
                if (rent > 0)
                {
                    m_Results[o + HouseholdRentSum] += rent;
                    m_Results[o + HouseholdRentPayers]++;
                }
            }
        }

        /// <summary>Companies by the kind of property they rent, plus their jobs.</summary>
        [BurstCompile]
        private partial struct CompanyJob : IJobEntity
        {
            [ReadOnly] public ComponentLookup<CurrentDistrict> m_CurrentDistricts;
            [ReadOnly] public ComponentLookup<CommercialProperty> m_Commercial;
            [ReadOnly] public ComponentLookup<OfficeProperty> m_Office;
            [ReadOnly] public ComponentLookup<IndustrialProperty> m_Industrial;
            [ReadOnly] public ComponentLookup<WorkProvider> m_WorkProviders;
            [ReadOnly] public BufferLookup<Employee> m_Employees;
            [ReadOnly] public NativeParallelHashMap<Entity, int> m_RowByDistrict;

            public NativeArray<int> m_Results;

            private void Execute(Entity entity, in CompanyData company, in PropertyRenter renter)
            {
                Entity property = renter.m_Property;
                if (property == Entity.Null)
                    return;

                // Office properties are also industrial in the game's data, so test office first.
                int kind = m_Office.HasComponent(property) ? CompaniesOffice
                    : m_Industrial.HasComponent(property) ? CompaniesIndustrial
                    : m_Commercial.HasComponent(property) ? CompaniesCommercial
                    : -1;

                int jobs = m_WorkProviders.TryGetComponent(entity, out WorkProvider work) ? work.m_MaxWorkers : 0;
                int filled = m_Employees.TryGetBuffer(entity, out DynamicBuffer<Employee> employees) ? employees.Length : 0;

                Add(0, kind, jobs, filled);
                if (m_CurrentDistricts.TryGetComponent(property, out CurrentDistrict district) &&
                    m_RowByDistrict.TryGetValue(district.m_District, out int row))
                    Add(row, kind, jobs, filled);
            }

            private void Add(int row, int kind, int jobs, int filled)
            {
                int o = row * Stride;
                if (kind >= 0)
                    m_Results[o + kind]++;
                m_Results[o + JobsTotal] += jobs;
                m_Results[o + JobsFilled] += filled;
            }
        }

        /// <summary>Every top-level building: zoning kind, condition, dwellings, land value and city services.</summary>
        [BurstCompile]
        private partial struct BuildingJob : IJobEntity
        {
            [ReadOnly] public ComponentLookup<ResidentialProperty> m_Residential;
            [ReadOnly] public ComponentLookup<CommercialProperty> m_Commercial;
            [ReadOnly] public ComponentLookup<OfficeProperty> m_Office;
            [ReadOnly] public ComponentLookup<IndustrialProperty> m_Industrial;
            [ReadOnly] public ComponentLookup<Abandoned> m_Abandoned;
            [ReadOnly] public ComponentLookup<Condemned> m_Condemned;
            [ReadOnly] public ComponentLookup<PropertyOnMarket> m_OnMarket;
            [ReadOnly] public ComponentLookup<LandValue> m_LandValues;
            [ReadOnly] public ComponentLookup<Household> m_Households;
            [ReadOnly] public ComponentLookup<WorkProvider> m_WorkProviders;
            [ReadOnly] public BufferLookup<Employee> m_Employees;
            [ReadOnly] public BufferLookup<Renter> m_Renters;
            [ReadOnly] public ComponentLookup<BuildingPropertyData> m_BuildingPropertyData;
            [ReadOnly] public ComponentLookup<ServiceObjectData> m_ServiceObjectData;
            [ReadOnly] public ComponentLookup<ServiceData> m_ServiceData;
            [ReadOnly] public NativeParallelHashMap<Entity, int> m_RowByDistrict;

            public NativeArray<int> m_Results;

            private void Execute(Entity entity, in Building building, in CurrentDistrict district, in PrefabRef prefabRef)
            {
                int row = m_RowByDistrict.TryGetValue(district.m_District, out int found) ? found : -1;
                Count(0, entity, building, prefabRef.m_Prefab);
                if (row > 0)
                    Count(row, entity, building, prefabRef.m_Prefab);
            }

            private void Count(int row, Entity entity, in Building building, Entity prefab)
            {
                int o = row * Stride;
                bool residential = m_Residential.HasComponent(entity);
                bool office = m_Office.HasComponent(entity);
                bool industrial = !office && m_Industrial.HasComponent(entity);
                bool commercial = m_Commercial.HasComponent(entity);
                bool zoned = residential || office || industrial || commercial;

                if (residential) m_Results[o + BuildingsResidential]++;
                if (commercial) m_Results[o + BuildingsCommercial]++;
                if (industrial) m_Results[o + BuildingsIndustrial]++;
                if (office) m_Results[o + BuildingsOffice]++;
                if (m_Abandoned.HasComponent(entity)) m_Results[o + BuildingsAbandoned]++;
                if (m_Condemned.HasComponent(entity)) m_Results[o + BuildingsCondemned]++;
                if (m_OnMarket.HasComponent(entity)) m_Results[o + BuildingsOnMarket]++;

                if (zoned && m_LandValues.TryGetComponent(building.m_RoadEdge, out LandValue landValue))
                {
                    m_Results[o + LandValueSum] += (int)math.round(landValue.m_LandValue);
                    m_Results[o + LandValueSamples]++;
                }

                if (residential && m_BuildingPropertyData.TryGetComponent(prefab, out BuildingPropertyData property))
                {
                    m_Results[o + Dwellings] += property.m_ResidentialProperties;
                    if (m_Renters.TryGetBuffer(entity, out DynamicBuffer<Renter> renters))
                    {
                        for (int i = 0; i < renters.Length; i++)
                        {
                            if (m_Households.HasComponent(renters[i].m_Renter))
                                m_Results[o + DwellingsOccupied]++;
                        }
                    }
                }

                // City service buildings: counted per service, and their own jobs (companies are counted in CompanyJob).
                if (!zoned &&
                    m_ServiceObjectData.TryGetComponent(prefab, out ServiceObjectData serviceObject) &&
                    m_ServiceData.TryGetComponent(serviceObject.m_Service, out ServiceData service))
                {
                    m_Results[o + BuildingsService]++;
                    int index = (int)service.m_Service;
                    if (index >= 0 && index < ServiceCount)
                        m_Results[o + ServicesInDistrict + index]++;

                    if (m_WorkProviders.TryGetComponent(entity, out WorkProvider work))
                    {
                        m_Results[o + JobsTotal] += work.m_MaxWorkers;
                        if (m_Employees.TryGetBuffer(entity, out DynamicBuffer<Employee> employees))
                            m_Results[o + JobsFilled] += employees.Length;
                    }
                }
            }
        }

        /// <summary>Service buildings restricted to serve chosen districts (vanilla "Districts" section of a building).</summary>
        [BurstCompile]
        private partial struct ServiceDistrictJob : IJobEntity
        {
            [ReadOnly] public ComponentLookup<ServiceObjectData> m_ServiceObjectData;
            [ReadOnly] public ComponentLookup<ServiceData> m_ServiceData;
            [ReadOnly] public NativeParallelHashMap<Entity, int> m_RowByDistrict;

            public NativeArray<int> m_Results;

            private void Execute(in DynamicBuffer<ServiceDistrict> districts, in PrefabRef prefabRef)
            {
                if (districts.Length == 0 ||
                    !m_ServiceObjectData.TryGetComponent(prefabRef.m_Prefab, out ServiceObjectData serviceObject) ||
                    !m_ServiceData.TryGetComponent(serviceObject.m_Service, out ServiceData service))
                    return;
                int index = (int)service.m_Service;
                if (index < 0 || index >= ServiceCount)
                    return;

                // City row: how many buildings of this service are restricted to districts at all.
                m_Results[ServicesAssigned + index]++;
                for (int i = 0; i < districts.Length; i++)
                {
                    if (m_RowByDistrict.TryGetValue(districts[i].m_District, out int row))
                        m_Results[row * Stride + ServicesAssigned + index]++;
                }
            }
        }

        private EntityQuery m_CitizenQuery;
        private EntityQuery m_HouseholdQuery;
        private EntityQuery m_CompanyQuery;
        private EntityQuery m_BuildingQuery;
        private EntityQuery m_ServiceDistrictQuery;
        private EntityQuery m_LeisureConfigQuery;
        private EntityQuery m_HappinessConfigQuery;
        private EntityQuery m_ServicePrefabQuery;
        private PrefabSystem m_PrefabSystem;
        private Entity[] m_Districts = new Entity[0];

        public NativeArray<int> m_Results;

        /// <summary>Active policies as "row\tprefabName" (UI translates Policy.TITLE[prefabName]).</summary>
        public string[] Policies { get; private set; } = new string[0];

        /// <summary>Service prefab name per CityService index (UI translates Services.NAME[name]); empty if none.</summary>
        public string[] ServiceNames { get; private set; } = new string[ServiceCount];

        public bool IsPanelVisible { get; set; }

        protected override void OnCreate()
        {
            base.OnCreate();
            m_PrefabSystem = World.GetOrCreateSystemManaged<PrefabSystem>();
            m_Results = new NativeArray<int>(Stride, Allocator.Persistent);
            m_CitizenQuery = SystemAPI.QueryBuilder()
                .WithAll<Citizen, HouseholdMember>()
                .WithNone<Deleted, Temp>()
                .Build();
            m_HouseholdQuery = SystemAPI.QueryBuilder()
                .WithAll<Household, PropertyRenter>()
                .WithNone<TouristHousehold, CommuterHousehold, Deleted, Temp>()
                .Build();
            m_CompanyQuery = SystemAPI.QueryBuilder()
                .WithAll<CompanyData, PropertyRenter>()
                .WithNone<Deleted, Temp>()
                .Build();
            // Owner excludes service upgrades and sub-buildings so each building counts once.
            m_BuildingQuery = SystemAPI.QueryBuilder()
                .WithAll<Building, CurrentDistrict, PrefabRef>()
                .WithNone<Owner, Deleted, Temp>()
                .Build();
            m_ServiceDistrictQuery = SystemAPI.QueryBuilder()
                .WithAll<ServiceDistrict, PrefabRef>()
                .WithNone<Deleted, Temp>()
                .Build();
            m_LeisureConfigQuery = SystemAPI.QueryBuilder().WithAll<LeisureConfigData>().Build();
            m_HappinessConfigQuery = SystemAPI.QueryBuilder().WithAll<CitizenHappinessParameterData>().Build();
            m_ServicePrefabQuery = SystemAPI.QueryBuilder().WithAll<ServiceData, PrefabData>().Build();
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

        /// <summary>Districts to report, in display order. Row 0 is always the whole city.</summary>
        public void SetDistricts(Entity[] districts)
        {
            m_Districts = districts;
        }

        public void Recalculate()
        {
            int rows = m_Districts.Length + 1;
            if (m_Results.Length != rows * Stride)
            {
                m_Results.Dispose();
                m_Results = new NativeArray<int>(rows * Stride, Allocator.Persistent);
            }
            else
            {
                for (int i = 0; i < m_Results.Length; i++)
                    m_Results[i] = 0;
            }

            NativeParallelHashMap<Entity, int> rowByDistrict = new NativeParallelHashMap<Entity, int>(rows, Allocator.TempJob);
            for (int i = 0; i < m_Districts.Length; i++)
                rowByDistrict.TryAdd(m_Districts[i], i + 1);

            bool hasLeisureConfig = !m_LeisureConfigQuery.IsEmptyIgnoreFilter;
            bool hasHappinessConfig = !m_HappinessConfigQuery.IsEmptyIgnoreFilter;

            // The jobs share m_Results, so each one completes before the next is scheduled.
            Dependency = new CitizenJob
            {
                m_Households = SystemAPI.GetComponentLookup<Household>(true),
                m_PropertyRenters = SystemAPI.GetComponentLookup<PropertyRenter>(true),
                m_CurrentDistricts = SystemAPI.GetComponentLookup<CurrentDistrict>(true),
                m_MovingAways = SystemAPI.GetComponentLookup<MovingAway>(true),
                m_HealthProblems = SystemAPI.GetComponentLookup<HealthProblem>(true),
                m_Workers = SystemAPI.GetComponentLookup<Worker>(true),
                m_Students = SystemAPI.GetComponentLookup<Student>(true),
                m_RowByDistrict = rowByDistrict,
                m_LeisureConfig = hasLeisureConfig ? m_LeisureConfigQuery.GetSingleton<LeisureConfigData>() : default,
                m_HasLeisureConfig = hasLeisureConfig,
                m_Results = m_Results,
            }.Schedule(m_CitizenQuery, Dependency);
            Dependency.Complete();

            if (hasHappinessConfig)
            {
                Dependency = new HouseholdJob
                {
                    m_CurrentDistricts = SystemAPI.GetComponentLookup<CurrentDistrict>(true),
                    m_MovingAways = SystemAPI.GetComponentLookup<MovingAway>(true),
                    m_Resources = SystemAPI.GetBufferLookup<Resources>(true),
                    m_RowByDistrict = rowByDistrict,
                    m_WealthThresholds = m_HappinessConfigQuery.GetSingleton<CitizenHappinessParameterData>().m_WealthyMoneyAmount,
                    m_Results = m_Results,
                }.Schedule(m_HouseholdQuery, Dependency);
                Dependency.Complete();
            }

            Dependency = new CompanyJob
            {
                m_CurrentDistricts = SystemAPI.GetComponentLookup<CurrentDistrict>(true),
                m_Commercial = SystemAPI.GetComponentLookup<CommercialProperty>(true),
                m_Office = SystemAPI.GetComponentLookup<OfficeProperty>(true),
                m_Industrial = SystemAPI.GetComponentLookup<IndustrialProperty>(true),
                m_WorkProviders = SystemAPI.GetComponentLookup<WorkProvider>(true),
                m_Employees = SystemAPI.GetBufferLookup<Employee>(true),
                m_RowByDistrict = rowByDistrict,
                m_Results = m_Results,
            }.Schedule(m_CompanyQuery, Dependency);
            Dependency.Complete();

            Dependency = new BuildingJob
            {
                m_Residential = SystemAPI.GetComponentLookup<ResidentialProperty>(true),
                m_Commercial = SystemAPI.GetComponentLookup<CommercialProperty>(true),
                m_Office = SystemAPI.GetComponentLookup<OfficeProperty>(true),
                m_Industrial = SystemAPI.GetComponentLookup<IndustrialProperty>(true),
                m_Abandoned = SystemAPI.GetComponentLookup<Abandoned>(true),
                m_Condemned = SystemAPI.GetComponentLookup<Condemned>(true),
                m_OnMarket = SystemAPI.GetComponentLookup<PropertyOnMarket>(true),
                m_LandValues = SystemAPI.GetComponentLookup<LandValue>(true),
                m_Households = SystemAPI.GetComponentLookup<Household>(true),
                m_WorkProviders = SystemAPI.GetComponentLookup<WorkProvider>(true),
                m_Employees = SystemAPI.GetBufferLookup<Employee>(true),
                m_Renters = SystemAPI.GetBufferLookup<Renter>(true),
                m_BuildingPropertyData = SystemAPI.GetComponentLookup<BuildingPropertyData>(true),
                m_ServiceObjectData = SystemAPI.GetComponentLookup<ServiceObjectData>(true),
                m_ServiceData = SystemAPI.GetComponentLookup<ServiceData>(true),
                m_RowByDistrict = rowByDistrict,
                m_Results = m_Results,
            }.Schedule(m_BuildingQuery, Dependency);
            Dependency.Complete();

            Dependency = new ServiceDistrictJob
            {
                m_ServiceObjectData = SystemAPI.GetComponentLookup<ServiceObjectData>(true),
                m_ServiceData = SystemAPI.GetComponentLookup<ServiceData>(true),
                m_RowByDistrict = rowByDistrict,
                m_Results = m_Results,
            }.Schedule(m_ServiceDistrictQuery, Dependency);
            Dependency.Complete();

            rowByDistrict.Dispose();

            ReadDistrictsOnMainThread();
        }

        /// <summary>Area, active policies and service names: few entities, so plain EntityManager reads.</summary>
        private void ReadDistrictsOnMainThread()
        {
            var policies = new List<string>();
            float cityArea = 0f;
            for (int i = 0; i < m_Districts.Length; i++)
            {
                Entity district = m_Districts[i];
                int row = i + 1;
                if (EntityManager.TryGetComponent(district, out Geometry geometry))
                {
                    m_Results[row * Stride + AreaSquareMetres] = (int)math.round(geometry.m_SurfaceArea);
                    cityArea += geometry.m_SurfaceArea;
                }

                if (!EntityManager.TryGetBuffer(district, true, out DynamicBuffer<Policy> districtPolicies))
                    continue;
                for (int p = 0; p < districtPolicies.Length; p++)
                {
                    Policy policy = districtPolicies[p];
                    if ((policy.m_Flags & PolicyFlags.Active) == 0 || !EntityManager.Exists(policy.m_Policy))
                        continue;
                    policies.Add(row + "\t" + m_PrefabSystem.GetPrefabName(policy.m_Policy));
                }
            }
            // City row: total districted area.
            m_Results[AreaSquareMetres] = (int)math.round(cityArea);
            Policies = policies.ToArray();

            var names = new string[ServiceCount];
            using (NativeArray<Entity> services = m_ServicePrefabQuery.ToEntityArray(Allocator.Temp))
            {
                for (int i = 0; i < services.Length; i++)
                {
                    int index = (int)EntityManager.GetComponentData<ServiceData>(services[i]).m_Service;
                    if (index >= 0 && index < ServiceCount && string.IsNullOrEmpty(names[index]))
                        names[index] = m_PrefabSystem.GetPrefabName(services[i]);
                }
            }
            for (int i = 0; i < ServiceCount; i++)
                names[i] ??= string.Empty;
            ServiceNames = names;
        }
    }
}
