// Throwaway: an app that may show notifications, as a mail app does.
#import <UIKit/UIKit.h>
#import <UserNotifications/UserNotifications.h>
@interface App : UIResponder <UIApplicationDelegate> @property(nonatomic) UIWindow *window; @end
@implementation App
- (BOOL)application:(UIApplication *)a didFinishLaunchingWithOptions:(NSDictionary *)o {
  self.window = [[UIWindow alloc] initWithFrame:UIScreen.mainScreen.bounds];
  self.window.rootViewController = [UIViewController new]; [self.window makeKeyAndVisible];
  [UNUserNotificationCenter.currentNotificationCenter requestAuthorizationWithOptions:(NSProcessInfo.processInfo.environment[@"QUIET"] ? UNAuthorizationOptionProvisional : 0) | UNAuthorizationOptionAlert | UNAuthorizationOptionSound | UNAuthorizationOptionBadge completionHandler:^(BOOL ok, NSError *e) { printf("SAY allowed %d\n", ok); fflush(stdout); }];
  return YES;
}
@end
int main(int c, char **v) { @autoreleasepool { return UIApplicationMain(c, v, nil, @"App"); } }
