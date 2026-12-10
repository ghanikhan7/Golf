"""Pydantic schemas for system health and platform metadata endpoints."""

from pydantic import BaseModel


class HealthResponse(BaseModel):
    """Health check response confirming API and database readiness."""

    status: str
    service: str
    environment: str
    database_backend: str
    prototype_mode: bool = True


class ModuleDescriptor(BaseModel):
    """Descriptor for a product module in the SQUEEZ Golf Trips shell."""

    key: str
    name: str
    phase: str
    route: str
    status: str


class PlatformMetaResponse(BaseModel):
    """Platform metadata summarizing registered modules, domain tables, and entity counts."""

    service: str
    architecture: str
    database_backend: str
    prototype_mode: bool
    simulated_financials: bool
    modules: list[ModuleDescriptor]
    domain_tables: list[str]
    entity_counts: dict[str, int]
