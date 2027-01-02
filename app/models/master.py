from pydantic import BaseModel, Field, ConfigDict, field_validator
from typing import Optional


class ManufacturerBase(BaseModel):
    manufacturer_id: str = Field(..., min_length=2, max_length=64, description="Unique Manufacturer Identifier")
    name: str = Field(..., min_length=2, max_length=150, description="Manufacturer Name")
    company_prefix: str = Field(..., min_length=4, max_length=12, pattern=r"^\d{4,12}$", description="GS1 Company Prefix (digits)")
    is_active: bool = Field(default=True)

    @field_validator("manufacturer_id", "name", "company_prefix", mode="before")
    @classmethod
    def strip_text(cls, v):
        if isinstance(v, str):
            return v.strip()
        return v


class ManufacturerCreate(ManufacturerBase):
    pass


class ManufacturerUpdate(BaseModel):
    name: str = Field(..., min_length=2, max_length=150)
    company_prefix: str = Field(..., min_length=4, max_length=12, pattern=r"^\d{4,12}$")
    is_active: bool = Field(default=True)

    @field_validator("name", "company_prefix", mode="before")
    @classmethod
    def strip_name(cls, v):
        return v.strip() if isinstance(v, str) else v


class ManufacturerResponse(ManufacturerBase):
    id: int
    created_at: str
    updated_at: Optional[str] = None
    model_config = ConfigDict(from_attributes=True)


class PlantBase(BaseModel):
    manufacturer_id: str = Field(..., min_length=1, max_length=150, description="Linked Manufacturer ID or Name")
    plant_id: str = Field(..., min_length=2, max_length=64, description="Plant Code / ID")
    plant_name: Optional[str] = Field(default=None, max_length=150, description="Optional descriptive plant name")
    address: str = Field(..., min_length=3, max_length=500, description="Physical manufacturing plant address")
    is_active: bool = Field(default=True)

    @field_validator("manufacturer_id", "plant_id", "address", mode="before")
    @classmethod
    def strip_required(cls, v):
        return v.strip() if isinstance(v, str) else v

    @field_validator("plant_name", mode="before")
    @classmethod
    def strip_optional(cls, v):
        if isinstance(v, str):
            trimmed = v.strip()
            return trimmed if trimmed else None
        return v


class PlantCreate(PlantBase):
    pass


class PlantUpdate(BaseModel):
    manufacturer_id: str = Field(..., min_length=1, max_length=150)
    plant_name: Optional[str] = Field(default=None, max_length=150)
    address: str = Field(..., min_length=3, max_length=500)
    is_active: bool = Field(default=True)

    @field_validator("manufacturer_id", "address", mode="before")
    @classmethod
    def strip_required(cls, v):
        return v.strip() if isinstance(v, str) else v

    @field_validator("plant_name", mode="before")
    @classmethod
    def strip_optional(cls, v):
        if isinstance(v, str):
            trimmed = v.strip()
            return trimmed if trimmed else None
        return v


class PlantResponse(BaseModel):
    id: int
    plant_id: str
    plant_name: Optional[str] = None
    manufacturer_id: str
    manufacturer_name: str
    address: str
    is_active: bool
    created_at: str
    updated_at: Optional[str] = None
    model_config = ConfigDict(from_attributes=True)
