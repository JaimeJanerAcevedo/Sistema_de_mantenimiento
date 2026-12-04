from pydantic import BaseModel


class DashboardSummary(BaseModel):
    total_clients: int = 0
    total_assets: int = 0
    pending_orders: int = 0
    in_progress_orders: int = 0
    completed_orders: int = 0
    total_revenue: float = 0.0
