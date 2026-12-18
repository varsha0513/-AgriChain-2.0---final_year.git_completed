import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { BlockchainProvider } from './context/BlockchainContext';

// Auth pages
import Login from './pages/Auth/Login';
import Register from './pages/Auth/Register';

// Dashboard pages
import FarmerDashboard from './pages/Dashboard/FarmerDashboard';
import DistributorDashboard from './pages/Dashboard/DistributorDashboard';
import TransportDashboard from './pages/Dashboard/TransportDashboard';
import RetailerDashboard from './pages/Dashboard/RetailerDashboard';
import ConsumerDashboard from './pages/Dashboard/ConsumerDashboard';

// Other pages
import BatchDetails from './pages/BatchDetails';
import ScanPortal from './pages/Passport/ScanPortal';
import PassportPage from './pages/Passport/PassportPage';
import PassportLabel from './pages/Passport/PassportLabel';
import AdminPassport from './pages/Passport/AdminPassport';
import Marketplace from './pages/Marketplace';
import ProductDetails from './pages/ProductDetails';
import Checkout from './pages/Checkout';
import Cart from './pages/Cart';
import MyOrders from './pages/MyOrders';
import OrderDetails from './pages/OrderDetails';
import SellerDashboard from './pages/SellerDashboard';
import AdminDashboard from './pages/AdminDashboard';
import NotFound from './pages/NotFound';
import PaymentCheckoutPage from './pages/PaymentCheckoutPage';
import PaymentSuccessPage from './pages/PaymentSuccessPage';
import SupplyChain from './pages/SupplyChain';
import CropSaleSettlement from './pages/CropSaleSettlement';
import Sustainability from './pages/Sustainability';

// Finance pages
import FinanceLayout from './components/finance/FinanceLayout';
import FinanceLogin from './pages/Finance/FinanceLogin';
import FinanceRegister from './pages/Finance/FinanceRegister';
import FinanceDashboard from './pages/Finance/FinanceDashboard';
import FinanceFarmers from './pages/Finance/FinanceFarmers';
import FinanceFarmerProfile from './pages/Finance/FinanceFarmerProfile';
import FinanceApplications from './pages/Finance/FinanceApplications';
import FinanceApplicationDetail from './pages/Finance/FinanceApplicationDetail';
import FinanceOffers from './pages/Finance/FinanceOffers';
import FinanceLoans from './pages/Finance/FinanceLoans';
import FinanceLoanDetail from './pages/Finance/FinanceLoanDetail';
import FinanceAnalytics from './pages/Finance/FinanceAnalytics';
import FinanceReports from './pages/Finance/FinanceReports';
import FinanceNotifications from './pages/Finance/FinanceNotifications';
import FinanceProfile from './pages/Finance/FinanceProfile';
import FinanceAdminVerification from './pages/Finance/FinanceAdminVerification';
import FarmerFinanceDashboard from './pages/Finance/FarmerFinanceDashboard';
import FarmerApply from './pages/Finance/FarmerApply';
import FarmerExpenses from './pages/Finance/FarmerExpenses';
import FarmerConsents from './pages/Finance/FarmerConsents';
import FarmerProfile from './pages/Finance/FarmerProfile';

// Components
import PrivateRoute from './components/PrivateRoute';
import PublicRoute from './components/PublicRoute';

function App() {
  return (
    <Router>
      <AuthProvider>
        <BlockchainProvider>
          <Routes>
            {/* Public routes */}
            <Route path="/" element={<PublicRoute><Login /></PublicRoute>} />
            <Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />
            <Route path="/register" element={<PublicRoute><Register /></PublicRoute>} />
            <Route path="/batch/:id" element={<BatchDetails />} />
            <Route path="/store" element={<Marketplace />} />
            <Route path="/marketplace" element={<Navigate to="/store" replace />} />
            <Route path="/product/:id" element={<ProductDetails />} />
            <Route path="/cart" element={<Cart />} />
            <Route path="/scan" element={<ScanPortal />} />
            <Route path="/passport/:batchId" element={<PassportPage />} />
            <Route
              path="/passport/:batchId/label"
              element={
                <PrivateRoute roles={['Farmer', 'Retailer', 'Admin']}>
                  <PassportLabel />
                </PrivateRoute>
              }
            />
            <Route
              path="/checkout"
              element={
                <PrivateRoute>
                  <Checkout />
                </PrivateRoute>
              }
            />
            <Route
              path="/orders"
              element={
                <PrivateRoute>
                  <MyOrders />
                </PrivateRoute>
              }
            />
            <Route
              path="/order/:id"
              element={
                <PrivateRoute>
                  <OrderDetails />
                </PrivateRoute>
              }
            />
            <Route
              path="/payment/checkout"
              element={
                <PrivateRoute>
                  <PaymentCheckoutPage />
                </PrivateRoute>
              }
            />
            <Route
              path="/payment/success"
              element={
                <PrivateRoute>
                  <PaymentSuccessPage />
                </PrivateRoute>
              }
            />

            {/* Protected dashboard routes */}
            <Route
              path="/dashboard/farmer"
              element={
                <PrivateRoute role="Farmer">
                  <FarmerDashboard />
                </PrivateRoute>
              }
            />
            <Route
              path="/dashboard/distributor"
              element={
                <PrivateRoute role="Distributor">
                  <DistributorDashboard />
                </PrivateRoute>
              }
            />
            <Route
              path="/dashboard/transport"
              element={
                <PrivateRoute role="Transport">
                  <TransportDashboard />
                </PrivateRoute>
              }
            />
            <Route
              path="/dashboard/retailer"
              element={
                <PrivateRoute role="Retailer">
                  <RetailerDashboard />
                </PrivateRoute>
              }
            />
            <Route
              path="/dashboard/consumer"
              element={
                <PrivateRoute role="Consumer">
                  <ConsumerDashboard />
                </PrivateRoute>
              }
            />
            <Route
              path="/dashboard/seller"
              element={
                <PrivateRoute roles={['Seller']}>
                  <SellerDashboard />
                </PrivateRoute>
              }
            />
            <Route
              path="/dashboard/admin"
              element={
                <PrivateRoute roles={['Admin']}>
                  <AdminDashboard />
                </PrivateRoute>
              }
            />

            <Route
              path="/dashboard/admin/passport"
              element={
                <PrivateRoute roles={['Admin']}>
                  <AdminPassport />
                </PrivateRoute>
              }
            />

            <Route
              path="/supply-chain"
              element={
                <PrivateRoute roles={['Farmer', 'Distributor', 'Transport', 'Retailer', 'Admin']}>
                  <SupplyChain />
                </PrivateRoute>
              }
            />

            <Route
              path="/crop-sales"
              element={
                <PrivateRoute roles={['Farmer', 'Distributor', 'Retailer', 'Admin']}>
                  <CropSaleSettlement />
                </PrivateRoute>
              }
            />

            <Route
              path="/sustainability"
              element={
                <PrivateRoute roles={['Farmer', 'Distributor', 'Transport', 'Retailer', 'Admin']}>
                  <Sustainability />
                </PrivateRoute>
              }
            />

            {/* Finance portal */}
            <Route
              path="/finance/login"
              element={
                <PublicRoute>
                  <FinanceLogin />
                </PublicRoute>
              }
            />
            <Route
              path="/finance/register"
              element={
                <PublicRoute>
                  <FinanceRegister />
                </PublicRoute>
              }
            />
            <Route
              path="/finance"
              element={
                <PrivateRoute roles={['Financier', 'Admin', 'Farmer']}>
                  <FinanceLayout />
                </PrivateRoute>
              }
            >
              <Route
                index
                element={
                  <PrivateRoute roles={['Financier', 'Admin']}>
                    <FinanceDashboard />
                  </PrivateRoute>
                }
              />
              <Route
                path="farmers"
                element={
                  <PrivateRoute roles={['Financier', 'Admin']}>
                    <FinanceFarmers />
                  </PrivateRoute>
                }
              />
              <Route
                path="farmers/:farmerId"
                element={
                  <PrivateRoute roles={['Financier', 'Admin']}>
                    <FinanceFarmerProfile />
                  </PrivateRoute>
                }
              />
              <Route
                path="applications"
                element={
                  <PrivateRoute roles={['Financier', 'Admin', 'Farmer']}>
                    <FinanceApplications />
                  </PrivateRoute>
                }
              />
              <Route
                path="applications/:applicationId"
                element={
                  <PrivateRoute roles={['Financier', 'Admin', 'Farmer']}>
                    <FinanceApplicationDetail />
                  </PrivateRoute>
                }
              />
              <Route
                path="offers"
                element={
                  <PrivateRoute roles={['Financier', 'Admin', 'Farmer']}>
                    <FinanceOffers />
                  </PrivateRoute>
                }
              />
              <Route
                path="loans"
                element={
                  <PrivateRoute roles={['Financier', 'Admin', 'Farmer']}>
                    <FinanceLoans />
                  </PrivateRoute>
                }
              />
              <Route
                path="loans/:loanId"
                element={
                  <PrivateRoute roles={['Financier', 'Admin', 'Farmer']}>
                    <FinanceLoanDetail />
                  </PrivateRoute>
                }
              />
              <Route
                path="analytics"
                element={
                  <PrivateRoute roles={['Financier', 'Admin']}>
                    <FinanceAnalytics />
                  </PrivateRoute>
                }
              />
              <Route
                path="reports"
                element={
                  <PrivateRoute roles={['Financier', 'Admin']}>
                    <FinanceReports />
                  </PrivateRoute>
                }
              />
              <Route
                path="notifications"
                element={
                  <PrivateRoute roles={['Financier', 'Admin', 'Farmer']}>
                    <FinanceNotifications />
                  </PrivateRoute>
                }
              />
              <Route
                path="profile"
                element={
                  <PrivateRoute roles={['Financier']}>
                    <FinanceProfile />
                  </PrivateRoute>
                }
              />
              <Route
                path="admin"
                element={
                  <PrivateRoute roles={['Admin']}>
                    <FinanceAdminVerification />
                  </PrivateRoute>
                }
              />
              <Route
                path="farmer"
                element={
                  <PrivateRoute roles={['Farmer']}>
                    <FarmerFinanceDashboard />
                  </PrivateRoute>
                }
              />
              <Route
                path="farmer/profile"
                element={
                  <PrivateRoute roles={['Farmer']}>
                    <FarmerProfile />
                  </PrivateRoute>
                }
              />
              <Route
                path="farmer/apply"
                element={
                  <PrivateRoute roles={['Farmer']}>
                    <FarmerApply />
                  </PrivateRoute>
                }
              />
              <Route
                path="farmer/loans"
                element={
                  <PrivateRoute roles={['Farmer']}>
                    <FinanceLoans />
                  </PrivateRoute>
                }
              />
              <Route
                path="farmer/expenses"
                element={
                  <PrivateRoute roles={['Farmer']}>
                    <FarmerExpenses />
                  </PrivateRoute>
                }
              />
              <Route
                path="farmer/consents"
                element={
                  <PrivateRoute roles={['Farmer']}>
                    <FarmerConsents />
                  </PrivateRoute>
                }
              />
              <Route
                path="farmer/notifications"
                element={
                  <PrivateRoute roles={['Farmer']}>
                    <FinanceNotifications />
                  </PrivateRoute>
                }
              />
            </Route>

            {/* 404 */}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </BlockchainProvider>
      </AuthProvider>
    </Router>
  );
}

export default App;
