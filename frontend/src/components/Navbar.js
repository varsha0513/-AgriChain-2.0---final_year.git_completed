import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useAuth } from '../context/AuthContext';
import { useBlockchain } from '../context/BlockchainContext';
import { LogOut, User, Menu, X, Wallet, ShoppingCart } from 'lucide-react';
import Button from './Button';
import { getCartCount } from '../utils/cart';

const WalletButton = () => {
  const { account, connected, connectWallet, disconnectWallet } = useBlockchain();

  const handleConnect = async () => {
    await connectWallet();
  };

  if (connected && account) {
    const short = `${account.slice(0, 6)}...${account.slice(-4)}`;
    return (
      <div className="flex items-center space-x-2">
        <span className="px-3 py-1 rounded-full text-xs font-medium bg-green-100 text-green-800 border border-green-200">
          Connected
        </span>
        <button
          onClick={disconnectWallet}
          className="flex items-center space-x-1 px-3 py-1 rounded-lg border border-gray-300 text-sm font-medium text-gray-700 hover:bg-gray-50"
          title={account}
        >
          <Wallet className="w-4 h-4 text-green-600" />
          <span className="font-mono text-xs">{short}</span>
        </button>
      </div>
    );
  }

  return (
    <button
      onClick={handleConnect}
      className="flex items-center space-x-2 px-4 py-2 rounded-lg bg-green-600 text-white text-sm font-semibold hover:bg-green-700 transition-colors"
    >
      <Wallet className="w-4 h-4" />
      <span>Connect Wallet</span>
    </button>
  );
};

const Navbar = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [cartCount, setCartCount] = React.useState(getCartCount());

  React.useEffect(() => {
    const sync = () => setCartCount(getCartCount());
    window.addEventListener('cart-updated', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('cart-updated', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const roleColors = {
    Farmer: 'bg-green-100 text-green-800',
    Distributor: 'bg-blue-100 text-blue-800',
    Transport: 'bg-purple-100 text-purple-800',
    Retailer: 'bg-orange-100 text-orange-800',
    Consumer: 'bg-gray-100 text-gray-800',
    Seller: 'bg-teal-100 text-teal-800',
    Financier: 'bg-cyan-100 text-cyan-800',
    Admin: 'bg-red-100 text-red-800',
  };

  return (
    <motion.nav
      initial={{ y: -100 }}
      animate={{ y: 0 }}
      transition={{ type: 'spring', stiffness: 100 }}
      className="bg-white shadow-md sticky top-0 z-30"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">
          {/* Logo */}
          <Link to={`/dashboard/${user?.role?.toLowerCase()}`}>
            <motion.div
              whileHover={{ scale: 1.05 }}
              className="flex items-center space-x-2"
            >
              <div className="w-10 h-10 bg-primary-600 rounded-lg flex items-center justify-center">
                <span className="text-white font-bold text-xl">🌾</span>
              </div>
              <span className="text-xl font-bold text-gray-900">
                AgriChain
              </span>
            </motion.div>
          </Link>

          {/* Desktop Menu */}
          <div className="hidden md:flex items-center space-x-4">
            <Link to="/store" className="text-sm font-medium text-gray-700 hover:text-green-700">
              AgriChain Store
            </Link>
            <Link to="/cart" className="relative text-sm font-medium text-gray-700 hover:text-green-700 flex items-center gap-1">
              <ShoppingCart className="w-4 h-4" />
              Cart
              {cartCount > 0 && (
                <span className="ml-1 inline-flex items-center justify-center min-w-[1.25rem] h-5 px-1 rounded-full bg-emerald-600 text-white text-xs">
                  {cartCount}
                </span>
              )}
            </Link>
            <Link to="/scan" className="text-sm font-medium text-gray-700 hover:text-green-700">
              Scan
            </Link>
            {user && (
              <>
                <Link to="/orders" className="text-sm font-medium text-gray-700 hover:text-green-700">
                  My Orders
                </Link>
                {['Farmer', 'Distributor', 'Transport', 'Retailer', 'Admin'].includes(user.role) && (
                  <Link to="/supply-chain" className="text-sm font-medium text-gray-700 hover:text-green-700">
                    Supply Chain
                  </Link>
                )}
                {['Farmer', 'Distributor', 'Transport', 'Retailer', 'Admin'].includes(user.role) && (
                  <Link to="/sustainability" className="text-sm font-medium text-gray-700 hover:text-green-700">
                    Sustainability
                  </Link>
                )}
                {['Farmer', 'Distributor', 'Retailer', 'Admin'].includes(user.role) && (
                  <Link to="/crop-sales" className="text-sm font-medium text-gray-700 hover:text-green-700">
                    Crop Sales
                  </Link>
                )}
                {user.role === 'Farmer' && (
                  <Link to="/dashboard/farmer" className="text-sm font-medium text-gray-700 hover:text-green-700">
                    Farmer Dashboard
                  </Link>
                )}
                {user.role === 'Seller' && (
                  <Link to="/dashboard/seller" className="text-sm font-medium text-gray-700 hover:text-green-700">
                    Seller Dashboard
                  </Link>
                )}
                {user.role === 'Admin' && (
                  <Link to="/dashboard/admin" className="text-sm font-medium text-gray-700 hover:text-green-700">
                    Admin
                  </Link>
                )}
                {(user.role === 'Financier' || user.role === 'Admin') && (
                  <Link to="/finance" className="text-sm font-medium text-gray-700 hover:text-green-700">
                    Finance Portal
                  </Link>
                )}
                {user.role === 'Farmer' && (
                  <Link to="/finance/farmer" className="text-sm font-medium text-gray-700 hover:text-green-700">
                    AgriFinance
                  </Link>
                )}
                <WalletButton />
                <div className="flex items-center space-x-3">
                  <div
                    className={`px-3 py-1 rounded-full text-sm font-medium ${
                      roleColors[user.role] || 'bg-gray-100 text-gray-800'
                    }`}
                  >
                    {user.role}
                  </div>
                  <div className="flex items-center space-x-2">
                    <User className="w-5 h-5 text-gray-600" />
                    <span className="text-sm font-medium text-gray-700">
                      {user.name}
                    </span>
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleLogout}
                  icon={LogOut}
                >
                  Logout
                </Button>
              </>
            )}
          </div>

          {/* Mobile Menu Button */}
          <div className="md:hidden">
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="text-gray-600 hover:text-gray-900"
            >
              {mobileMenuOpen ? (
                <X className="w-6 h-6" />
              ) : (
                <Menu className="w-6 h-6" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Menu */}
      {mobileMenuOpen && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          className="md:hidden border-t bg-white"
        >
          <div className="px-4 py-4 space-y-3">
            <Link
              to="/store"
              className="block text-sm font-medium text-gray-700 hover:text-green-700"
              onClick={() => setMobileMenuOpen(false)}
            >
              AgriChain Store
            </Link>
            <Link
              to="/cart"
              className="block text-sm font-medium text-gray-700 hover:text-green-700"
              onClick={() => setMobileMenuOpen(false)}
            >
              Cart{cartCount > 0 ? ` (${cartCount})` : ''}
            </Link>
            <Link
              to="/scan"
              className="block text-sm font-medium text-gray-700 hover:text-green-700"
              onClick={() => setMobileMenuOpen(false)}
            >
              Scan
            </Link>
            {user && (
              <>
                <Link
                  to="/orders"
                  className="block text-sm font-medium text-gray-700 hover:text-green-700"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  My Orders
                </Link>
                {['Farmer', 'Distributor', 'Transport', 'Retailer', 'Admin'].includes(user.role) && (
                  <Link
                    to="/supply-chain"
                    className="block text-sm font-medium text-gray-700 hover:text-green-700"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    Supply Chain
                  </Link>
                )}
                {['Farmer', 'Distributor', 'Retailer', 'Admin'].includes(user.role) && (
                  <Link
                    to="/crop-sales"
                    className="block text-sm font-medium text-gray-700 hover:text-green-700"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    Crop Sales
                  </Link>
                )}
                {user.role === 'Farmer' && (
                  <Link
                    to="/dashboard/farmer"
                    className="block text-sm font-medium text-gray-700 hover:text-green-700"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    Farmer Dashboard
                  </Link>
                )}
                {user.role === 'Seller' && (
                  <Link
                    to="/dashboard/seller"
                    className="block text-sm font-medium text-gray-700 hover:text-green-700"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    Seller Dashboard
                  </Link>
                )}
                {user.role === 'Admin' && (
                  <Link
                    to="/dashboard/admin"
                    className="block text-sm font-medium text-gray-700 hover:text-green-700"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    Admin
                  </Link>
                )}
                <WalletButton />
                <div className="flex items-center space-x-2">
                  <User className="w-5 h-5 text-gray-600" />
                  <span className="text-sm font-medium text-gray-700">
                    {user.name}
                  </span>
                </div>
                <div
                  className={`inline-block px-3 py-1 rounded-full text-sm font-medium ${
                    roleColors[user.role] || 'bg-gray-100 text-gray-800'
                  }`}
                >
                  {user.role}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleLogout}
                  icon={LogOut}
                  className="w-full"
                >
                  Logout
                </Button>
              </>
            )}
          </div>
        </motion.div>
      )}
    </motion.nav>
  );
};

export default Navbar;
