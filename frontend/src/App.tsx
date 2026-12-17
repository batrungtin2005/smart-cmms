import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import ProtectedRoute from "./components/ProtectedRoute";
import Layout from "./components/Layout";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Users from "./pages/Users";
import Assets from "./pages/Assets";
import Parts from "./pages/Parts";
import MaterialRequests from "./pages/MaterialRequests";
import WorkOrders from "./pages/WorkOrders";
import Schedules from "./pages/Schedules";
import Reports from "./pages/Reports";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<ProtectedRoute />}>
          <Route path="/" element={<Layout />}>
            <Route index element={<Dashboard />} />
            <Route path="users" element={<Users />} />
            <Route path="assets" element={<Assets />} />
            <Route path="parts" element={<Parts />} />
            <Route path="material-requests" element={<MaterialRequests />} />
            <Route path="work-orders" element={<WorkOrders />} />
            <Route path="schedules" element={<Schedules />} />
            <Route path="reports" element={<Reports />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
