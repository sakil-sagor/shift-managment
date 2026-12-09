
const Footer = () => {
  const footerLinks = {
    quickLinks: ["Home", "Services", "Pricing", "About Driver"],
    services: ["Airport Pick & Drop", "Corporate Rides", "City Pick & Drop"],
  };
  return (
    <footer className="w-full bg-black ">
      <div className="container mx-auto px-4 lg:px-8">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-4">
          {/* Logo and Description */}
       

          {/* Quick Links */}
          

    

        
        </div>

        {/* Bottom Section */}
        <div className="mt-12 border-t border-[#1e1e1e] pt-8">
          <p className="text-center text-sm leading-[30px] font-normal tracking-[-0.50px] text-[#7f7f7f]">
            © 2025 CalRide. All rights reserved. | Privacy Policy | Terms of
            Service
          </p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
